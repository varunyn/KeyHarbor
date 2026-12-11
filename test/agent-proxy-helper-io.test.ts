import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const AgentProxyCoordinator = require("../src/modules/agent-proxy-coordinator");

const identity = {
  environmentId: "environment",
  environmentIncarnation: "1",
  environmentName: "dev",
  projectIncarnation: "1",
  projectName: "application",
};
const vault = {
  getEnvironmentTargetIdentity: () => identity,
  getSecret: () => ({ value: "synthetic-secret" }),
  getVaultId: () => "system",
  getVaultInstanceId: () => "instance",
  resolveEnvironmentTarget: () => ({
    environmentId: identity.environmentId,
    projectName: identity.projectName,
  }),
};
const session = {
  // oxlint-disable-next-line eslint/require-await -- The session contract is asynchronous.
  withActiveSession: async <T>(
    operation: (context: {
      signal: AbortSignal;
      vaults: { getByName: () => Promise<typeof vault> };
    }) => T
  ) =>
    operation({
      signal: new AbortController().signal,
      // oxlint-disable-next-line eslint/require-await -- Vault lookup is asynchronous in the real session.
      vaults: { getByName: async () => vault },
    }),
};

/** Writes a POSIX shell helper that speaks the private protocol on stdout. */
const fakeHelper = (t: TestContext, script: string): string => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "keyharbor-helper-"));
  t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
  const helperPath = path.join(directory, "helper.sh");
  fs.writeFileSync(helperPath, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return helperPath;
};

const createCoordinator = (helperPath: string) =>
  new AgentProxyCoordinator({
    approve: () => ({ approved: true }),
    helperPath,
    session,
  });

const SESSION_INPUT = {
  key: "TOKEN",
  origin: "https://example.com",
  projectName: "application",
};

test(
  "a helper that closes stdin ends the session instead of crashing with EPIPE",
  { skip: process.platform === "win32" },
  async (t) => {
    const helperPath = fakeHelper(
      t,
      [
        "exec 0<&-",
        `echo '{"type":"ready","port":1234,"caCertificate":"ca"}'`,
        "sleep 0.2",
        `echo '{"type":"authorize","id":"a","method":"GET","url":"https://example.com/","headers":{}}'`,
        "sleep 1",
      ].join("\n")
    );
    const uncaught: Error[] = [];
    const onUncaught = (error: Error) => uncaught.push(error);
    process.prependListener("uncaughtException", onUncaught);
    t.after(() => process.removeListener("uncaughtException", onUncaught));
    const coordinator = createCoordinator(helperPath);
    t.after(() => coordinator.clear());

    // Depending on timing, the closed stdin surfaces while the configuration is
    // written (the session ends before readiness) or on the next approval reply.
    // Either way the session must end cleanly rather than crash the process.
    await coordinator.createSession(SESSION_INPUT).catch((error: Error) => {
      assert.equal(error.name, "AbortError");
    });
    await delay(700);

    assert.deepEqual(uncaught, []);
  }
);

test(
  "helper output decodes multi-byte characters split across chunks",
  { skip: process.platform === "win32" },
  async (t) => {
    const helperPath = fakeHelper(
      t,
      [
        String.raw`printf '{"type":"ready","port":1234,"caCertificate":"\303'`,
        "sleep 0.2",
        String.raw`printf '\251"}\n'`,
        "sleep 1",
      ].join("\n")
    );
    const coordinator = createCoordinator(helperPath);
    t.after(() => coordinator.clear());

    const info = await coordinator.createSession(SESSION_INPUT);

    assert.equal(info.caCertificate, "é");
  }
);
