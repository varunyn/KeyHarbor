import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { setupHttpVault } from "./http-vault-fixture";

type Bridge = Awaited<ReturnType<typeof setupHttpVault>>;

const listen = async (t: TestContext, bridge: Bridge) => {
  const transport = http.createServer((req, res) => {
    void bridge.server.handleRequest(req, res);
  });
  t.after(() => {
    transport.close();
    transport.closeAllConnections();
  });
  transport.listen(0, "127.0.0.1");
  await once(transport, "listening");
  // SAFETY: A TCP listener bound to a host and port reports an AddressInfo.
  const { port } = transport.address() as AddressInfo;
  return port;
};

const openRequest = (port: number, token: string) =>
  http.request({
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    host: "127.0.0.1",
    method: "POST",
    port,
  });

const SET_SECRET = {
  environmentName: "dev",
  key: "TOKEN",
  projectName: "application",
};

test("setSecret rejects malformed keys and values before showing an approval", async (t) => {
  const { server, vault, devTarget } = await setupHttpVault(t);
  let approvals = 0;
  server.setApprovalCallback(() => {
    approvals += 1;
    return { approved: true };
  });
  for (const data of [
    { ...SET_SECRET, value: 42 },
    { ...SET_SECRET, key: "", value: "x" },
    { ...SET_SECRET, key: "   ", value: "x" },
    { environmentName: "dev", projectName: "application", value: "x" },
  ]) {
    // Sequential requests keep the approval counter deterministic.
    // eslint-disable-next-line no-await-in-loop
    const response = await server.handleAction("setSecret", data);
    assert.equal(response.success, false);
  }
  assert.equal(approvals, 0);
  assert.equal(vault.getSecret(devTarget, "TOKEN").value, "synthetic-dev");
});

test("a disconnected client cancels its approval and the write never runs", async (t) => {
  const bridge = await setupHttpVault(t);
  const port = await listen(t, bridge);
  const promptSignals: (AbortSignal | null)[] = [];
  let prompted!: () => void;
  // eslint-disable-next-line promise/avoid-new -- The approval callback signals when the prompt is open.
  const promptOpen = new Promise<void>((resolve) => {
    prompted = resolve;
  });
  bridge.server.setApprovalCallback(async (_request, signal) => {
    promptSignals.push(signal);
    prompted();
    // Approve late, after the client is gone, to prove nothing executes.
    await delay(500);
    return { approved: true };
  });

  const req = openRequest(port, bridge.server.authToken);
  req.on("error", () => {
    // The test destroys this request on purpose.
  });
  req.end(
    JSON.stringify({
      action: "setSecret",
      data: { ...SET_SECRET, value: "must-not-commit" },
    })
  );
  await promptOpen;
  req.destroy();
  await delay(700);

  assert.equal(promptSignals[0]?.aborted, true);
  assert.equal(
    bridge.vault.getSecret(bridge.devTarget, "TOKEN").value,
    "synthetic-dev"
  );
});

test("request bodies decode multi-byte characters split across chunks", async (t) => {
  const bridge = await setupHttpVault(t);
  const port = await listen(t, bridge);
  bridge.server.setApprovalCallback(() => ({ approved: true }));
  const value = "é🧪";
  const body = Buffer.from(
    JSON.stringify({ action: "setSecret", data: { ...SET_SECRET, value } })
  );
  const split = body.indexOf(Buffer.from("🧪")) + 2;

  const req = openRequest(port, bridge.server.authToken);
  const response = once(req, "response");
  req.write(body.subarray(0, split));
  await delay(50);
  req.end(body.subarray(split));
  const [res] = await response;
  const chunks: Buffer[] = [];
  for await (const chunk of res) {
    chunks.push(chunk);
  }

  assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString("utf-8")), {
    success: true,
  });
  assert.equal(bridge.vault.getSecret(bridge.devTarget, "TOKEN").value, value);
});
