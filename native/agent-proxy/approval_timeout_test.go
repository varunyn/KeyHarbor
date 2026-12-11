package main

import (
	"bufio"
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// An approval that outlasts the tunnel ReadTimeout must still dispatch: the
// approval wait derives from r.Context(), which must not be cancelled by the
// connection read deadline once the request body has been read.
func TestApprovalOutlivesTunnelReadTimeout(t *testing.T) {
	origin, upstreamCA, closeServer := fixture(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		_, _ = io.WriteString(w, "approved")
	})
	defer closeServer()
	cfg := configure{Token: "synthetic-session-token-0123456789", Origin: origin, Methods: []string{"GET", "POST"}, PathPrefixes: []string{"/v1"}, AllowPrivateNetwork: true, TTLSeconds: 30, UpstreamCACertificate: upstreamCA}
	if err := validateConfig(&cfg); err != nil {
		t.Fatal(err)
	}
	caPEM, authority, err := newCA()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	helperOut, helperWriter := io.Pipe()
	parentReader, parentIn := io.Pipe()
	defer func() { _ = helperWriter.Close(); _ = parentIn.Close() }()
	ctl := &control{w: helperWriter, pending: map[string]chan message{}, cancel: cancel}
	go ctl.readLoop(bufio.NewReader(parentReader))
	events := make(chan wire, 4)
	go func() {
		reader := bufio.NewReader(helperOut)
		for {
			var event wire
			if readWire(reader, &event) != nil {
				return
			}
			events <- event
		}
	}()

	p := newProxy(ctx, cfg, authority, ctl, time.Now().Add(30*time.Second))
	p.readTimeout = 100 * time.Millisecond
	server := httptest.NewServer(p)
	defer server.Close()
	client := proxyClient(t, wire{Port: server.Listener.Addr().(*net.TCPAddr).Port, CACertificate: string(caPEM)})

	type result struct {
		status int
		body   string
		err    error
	}
	// GET starts net/http's background read immediately; POST starts it once
	// the body is consumed. Both must survive the elapsed read deadline.
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		done := make(chan result, 1)
		go func() {
			req, _ := http.NewRequest(method, origin+"/v1/slow-approval", nil)
			if method == http.MethodPost {
				req, _ = http.NewRequest(method, origin+"/v1/slow-approval", strings.NewReader(`{"synthetic":true}`))
				req.Header.Set("Content-Type", "application/json")
			}
			resp, err := client.Do(req)
			if err != nil {
				done <- result{err: err}
				return
			}
			defer resp.Body.Close()
			body, _ := io.ReadAll(resp.Body)
			done <- result{status: resp.StatusCode, body: string(body)}
		}()

		var request wire
		for request.Type != "authorize" {
			select {
			case request = <-events:
			case <-time.After(5 * time.Second):
				t.Fatalf("%s authorization event timeout", method)
			}
		}
		// Decide well after the read deadline would have fired.
		time.Sleep(10 * p.readTimeout)
		if err := writeWire(parentIn, map[string]any{"type": "authorization", "id": request.ID, "approved": true, "headerName": "Authorization", "headerValue": "Bearer synthetic-slow-credential"}); err != nil {
			t.Fatal(err)
		}
		select {
		case got := <-done:
			if got.err != nil {
				t.Fatal(got.err)
			}
			if got.status != http.StatusOK || got.body != "approved" {
				t.Fatalf("slow %s approval was not dispatched: status=%d body=%q", method, got.status, got.body)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("%s response timeout", method)
		}
	}
}
