import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import * as z from "zod/v4";

import type { HttpApprovalRequest } from "../src/modules/http-server-contracts.js";
import { setupHttpVault } from "./http-vault-fixture.js";

const CLI = fileURLToPath(new URL("../cli/keyharbor.js", import.meta.url));
const ARGS = {
  environmentName: "dev",
  key: "NEW_TOKEN",
  projectName: "application",
};
const VALUE = "synthetic secret\nsecond line 🧪";

const connect = async (
  t: TestContext,
  bridge: Awaited<ReturnType<typeof setupHttpVault>>,
  protocol: "2025-11-25" | "2026-07-28",
  onUrl?: (url: string) => Promise<"accept" | "decline">
) => {
  const transport = createServer((req, res) => {
    void bridge.server.handleRequest(req, res);
  });
  t.after(() => {
    transport.close();
    transport.closeAllConnections();
  });
  transport.listen(0, "127.0.0.1");
  await once(transport, "listening");
  const address = z.object({ port: z.number() }).parse(transport.address());
  const discovery = path.join(bridge.directory, ".keyharbor");
  await mkdir(discovery);
  await writeFile(
    path.join(discovery, "server-info.json"),
    JSON.stringify({
      authToken: bridge.server.authToken,
      host: "127.0.0.1",
      pid: process.pid,
      port: address.port,
    })
  );
  const client = new Client(
    { name: "secret-creation-test", version: "1.0.0" },
    {
      capabilities: onUrl ? { elicitation: { url: {} } } : {},
      versionNegotiation: {
        mode: protocol === "2025-11-25" ? "legacy" : { pin: protocol },
      },
    }
  );
  if (onUrl) {
    client.setRequestHandler("elicitation/create", async ({ params }) => {
      assert.ok(params.mode === "url");
      return { action: await onUrl(params.url) };
    });
  }
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      args: [CLI, "mcp", "--secretless"],
      command: process.execPath,
      env: { HOME: bridge.directory, USERPROFILE: bridge.directory },
      stderr: "pipe",
    })
  );
  assert.equal(client.getNegotiatedProtocolVersion(), protocol);
  return client;
};

test("secretless MCP can create a secret locally without including its value", async (t) => {
  const bridge = await setupHttpVault(t);
  const { devTarget, prodTarget, server, vault } = bridge;
  const requests: HttpApprovalRequest[] = [];
  server.setApprovalCallback((request: HttpApprovalRequest) => {
    requests.push(request);
    return { approved: true, secretValue: VALUE };
  });
  const client = await connect(t, bridge, "2026-07-28");
  const { tools } = await client.listTools();
  assert.ok(tools.some(({ name }) => name === "create_secret"));
  assert.ok(!tools.some(({ name }) => name === "set_secret"));

  const invalid = await client.callTool({
    arguments: { ...ARGS, value: "unexpected" },
    name: "create_secret",
  });
  assert.equal(invalid.isError, true);
  assert.equal(requests.length, 0);
  const result = await client.callTool({
    arguments: ARGS,
    name: "create_secret",
  });
  assert.deepEqual(result.structuredContent, { success: true });
  assert.ok(!JSON.stringify(result).includes("synthetic secret"));
  assert.equal(requests[0].action, "createSecret");
  assert.equal(requests[0].environmentName, "dev");
  assert.ok(!Object.hasOwn(requests[0], "secretValue"));
  assert.equal(vault.getSecret(devTarget, ARGS.key).value, VALUE);
  assert.ok(!Object.hasOwn(vault.getSecrets(prodTarget), ARGS.key));

  server.setApprovalCallback((request: HttpApprovalRequest) => {
    requests.push(request);
    return { approved: false };
  });
  const denied = await client.callTool({
    arguments: ARGS,
    name: "create_secret",
  });
  assert.equal(denied.isError, true);
  assert.ok(!JSON.stringify(denied).includes("already exists"));
  server.setApprovalCallback((request: HttpApprovalRequest) => {
    requests.push(request);
    return { approved: true, secretValue: "different value" };
  });
  const duplicate = await client.callTool({
    arguments: ARGS,
    name: "create_secret",
  });
  assert.equal(duplicate.isError, true);
  assert.ok(JSON.stringify(duplicate).includes("already exists"));
  assert.equal(requests.length, 3);
  assert.equal(vault.getSecret(devTarget, ARGS.key).value, VALUE);
});

for (const protocol of ["2025-11-25", "2026-07-28"] as const) {
  test(`MCP ${protocol} URL mode opens the matching desktop approval`, async (t) => {
    const bridge = await setupHttpVault(t);
    const { devTarget, server, vault } = bridge;
    let approvals = 0;
    server.setApprovalCallback(() => {
      approvals += 1;
      return { approved: true, secretValue: VALUE };
    });
    const client = await connect(t, bridge, protocol, async (url) => {
      assert.equal(approvals, 0);
      assert.equal(new URL(url).hostname, "127.0.0.1");
      const invalidPath = await fetch(new URL("/other", url));
      assert.equal(invalidPath.status, 404);
      const opened = await fetch(url);
      assert.equal(opened.status, 204);
      assert.equal(await opened.text(), "");
      return "accept";
    });
    const result = await client.callTool({
      arguments: ARGS,
      name: "create_secret",
    });
    assert.deepEqual(result.structuredContent, { success: true });
    assert.equal(approvals, 1);
    assert.equal(vault.getSecret(devTarget, ARGS.key).value, VALUE);
  });
}

test("declining the URL prompt creates no secret or desktop approval", async (t) => {
  const bridge = await setupHttpVault(t);
  bridge.server.setApprovalCallback(() => {
    assert.fail("Unexpected desktop approval");
  });
  const client = await connect(t, bridge, "2026-07-28", () =>
    Promise.resolve("decline")
  );
  const result = await client.callTool({
    arguments: ARGS,
    name: "create_secret",
  });
  assert.equal(result.isError, true);
  assert.ok(
    !Object.hasOwn(bridge.vault.getSecrets(bridge.devTarget), ARGS.key)
  );
});

test(
  "cancelling a pending MCP call aborts desktop entry and prevents the write",
  { timeout: 5000 },
  async (t) => {
    const bridge = await setupHttpVault(t);
    const lifecycle = new EventTarget();
    const prompted = once(lifecycle, "prompted");
    const cancelled = once(lifecycle, "cancelled");
    bridge.server.setApprovalCallback(
      async (_request: HttpApprovalRequest, signal: AbortSignal) => {
        const aborted = once(signal, "abort");
        lifecycle.dispatchEvent(new Event("prompted"));
        await aborted;
        lifecycle.dispatchEvent(new Event("cancelled"));
        return { approved: true, secretValue: VALUE };
      }
    );
    const client = await connect(t, bridge, "2026-07-28");
    await client.listTools();
    const controller = new AbortController();
    const toolCall = client.callTool(
      { arguments: ARGS, name: "create_secret" },
      { signal: controller.signal }
    );
    const rejected = assert.rejects(toolCall);
    await prompted;
    controller.abort();
    await Promise.all([cancelled, rejected]);
    assert.ok(
      !Object.hasOwn(bridge.vault.getSecrets(bridge.devTarget), ARGS.key)
    );
  }
);

test("desktop denial, empty approval, and an intervening write prevent creation", async (t) => {
  const { devTarget, server, vault } = await setupHttpVault(t);
  server.setApprovalCallback(() => ({ approved: false }));
  const denied = await server.handleAction("createSecret", ARGS);
  assert.equal(denied.success, false);
  server.setApprovalCallback(() => ({ approved: true }));
  const empty = await server.handleAction("createSecret", ARGS);
  assert.equal(empty.success, false);
  assert.ok(!Object.hasOwn(vault.getSecrets(devTarget), ARGS.key));
  server.setApprovalCallback(() => {
    vault.setSecret(devTarget, ARGS.key, "intervening value");
    return { approved: true, secretValue: VALUE };
  });
  const result = await server.handleAction("createSecret", ARGS);
  assert.equal(result.code, "ENVIRONMENT_TARGET_STALE");
  assert.equal(vault.getSecret(devTarget, ARGS.key).value, "intervening value");
});
