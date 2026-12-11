package netguard

import (
	"net"
	"testing"
)

func TestPrivateRangesBlockedByDefaultAndMetadataAlwaysBlocked(t *testing.T) {
	for _, raw := range []string{"127.0.0.1", "10.1.2.3", "192.0.2.1", "100.64.0.1", "fd00::1"} {
		if !isBlockedIP(net.ParseIP(raw), false) {
			t.Errorf("private or reserved address %s was allowed by default", raw)
		}
	}
	metadata := []string{"169.254.169.254", "169.254.170.2", "169.254.170.23", "169.254.0.23", "192.0.0.192", "100.100.100.200", "168.63.129.16", "fd00:ec2::254", "fd00:ec2::23", "fd20:ce::254"}
	for _, raw := range metadata {
		for _, allowPrivate := range []bool{false, true} {
			if !isBlockedIP(net.ParseIP(raw), allowPrivate) {
				t.Errorf("metadata address %s was allowed (allowPrivate=%v)", raw, allowPrivate)
			}
		}
		// The dialer unmaps IPv4-mapped IPv6 before applying the policy.
		mapped := "[::ffff:" + raw + "]:80"
		if net.ParseIP(raw).To4() != nil && checkDialAddress(mapped, true) == nil {
			t.Errorf("IPv4-mapped metadata address %s was allowed", mapped)
		}
	}
	for _, raw := range []string{"169.254.1.1", "192.0.0.1", "100.100.100.201"} {
		if isBlockedIP(net.ParseIP(raw), true) {
			t.Errorf("non-metadata private address %s was blocked with private network enabled", raw)
		}
	}
	if isBlockedIP(net.ParseIP("127.0.0.1"), true) {
		t.Fatal("explicit private-network support did not allow loopback")
	}
}
