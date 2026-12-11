import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { toWindowsCommandLine } from "../cli/child-command.js";
import {
  getCommandArguments,
  parseArguments,
  parseCommandOptions,
} from "../cli/keyharbor-arguments.js";

const CLI = fileURLToPath(new URL("../cli/keyharbor.js", import.meta.url));

interface DesktopRequest {
  action: string;
  data: Record<string, unknown>;
}

interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

type DesktopReply = (request: DesktopRequest) => {
  success: boolean;
  data?: unknown;
  error?: string;
};

/** Starts a synthetic desktop transport and a HOME that points the CLI at it. */
const startDesktop = async (
  t: test.TestContext,
  reply: DesktopReply
): Promise<{ home: string; requests: DesktopRequest[] }> => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "keyharbor-cli-"));
  t.after(() => fs.rmSync(home, { force: true, recursive: true }));
  const requests: DesktopRequest[] = [];
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString();
    }
    const payload = JSON.parse(body) as DesktopRequest;
    requests.push(payload);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(reply(payload)));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  fs.mkdirSync(path.join(home, ".keyharbor"));
  fs.writeFileSync(
    path.join(home, ".keyharbor", "server-info.json"),
    JSON.stringify({
      authToken: "synthetic-desktop-token",
      host: "127.0.0.1",
      pid: process.pid,
      port: address.port,
    })
  );
  return { home, requests };
};

const runCli = async (home: string, args: string[]): Promise<CliResult> => {
  const child = spawn(process.execPath, [CLI, ...args], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf-8");
  child.stderr.setEncoding("utf-8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const [code] = await once(child, "close");
  return { code, stderr, stdout };
};

const secretsReply: DesktopReply = ({ action }) => {
  if (action === "status") {
    return {
      data: { environmentProtocolVersion: 1, isUnlocked: true },
      success: true,
    };
  }
  assert.equal(action, "getAllSecrets");
  return { data: { API_KEY: { value: "synthetic-value" } }, success: true };
};

test("command options reject unknown, repeated, valueless, and empty flags", () => {
  const allowed = ["project", "prefix"];
  assert.equal(
    parseCommandOptions(["--bogus=1"], allowed).error,
    "Unknown option --bogus"
  );
  assert.match(
    parseCommandOptions(["--project=a", "--project=b"], allowed).error ?? "",
    /more than once/u
  );
  assert.match(
    parseCommandOptions(["--project"], allowed).error ?? "",
    /requires a value/u
  );
  assert.match(
    parseCommandOptions(["--project="], allowed).error ?? "",
    /non-empty/u
  );
  assert.equal(
    parseCommandOptions(["--prefix="], allowed, ["prefix"]).options.get(
      "prefix"
    ),
    ""
  );
});

test("command options keep '=' in values and stop at the first operand", () => {
  const parsed = parseCommandOptions(
    ["--project=a=b", "npm", "--project=child"],
    ["project"]
  );
  assert.equal(parsed.error, null);
  assert.equal(parsed.options.get("project"), "a=b");
  assert.deepEqual(parsed.operands, ["npm", "--project=child"]);
});

test("command arguments exclude everything after the child separator", () => {
  const parsed = parseArguments([
    "run",
    "--env=dev",
    "--project=app",
    "--",
    "node",
    "--project=evil",
  ]);
  assert.deepEqual(getCommandArguments(parsed), ["--project=app"]);
});

test("Windows command lines quote and escape every argument for cmd.exe", () => {
  assert.equal(
    toWindowsCommandLine(["npm", "run", "a b", 'say "hi"', "x&y", "dir\\"]),
    String.raw`"npm ^"run^" ^"a^ b^" ^"say^ \^"hi\^"^" ^"x^&y^" ^"dir\\^""`
  );
});

test("run passes child arguments verbatim, keeps status off stdout, and returns the exit code", async (t) => {
  const { home } = await startDesktop(t, secretsReply);
  const script =
    "process.stdout.write(JSON.stringify({ args: process.argv.slice(1), key: process.env.API_KEY })); process.exit(7);";
  const result = await runCli(home, [
    "run",
    "--project=demo",
    "--",
    process.execPath,
    "-e",
    script,
    "a b",
    "'quoted' \"double\"",
    "$HOME;|&",
    "--project=child",
  ]);
  assert.equal(result.code, 7, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    args: ["a b", "'quoted' \"double\"", "$HOME;|&", "--project=child"],
    key: "synthetic-value",
  });
  assert.match(result.stderr, /Requesting approval/u);
  assert.match(result.stderr, /1 secret\(s\) approved/u);
});

test("run ignores --project after the separator and rejects an empty project", async (t) => {
  const { home, requests } = await startDesktop(t, secretsReply);
  const missing = await runCli(home, [
    "run",
    "--",
    process.execPath,
    "--project=evil",
  ]);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /--project is required/u);
  const empty = await runCli(home, ["run", "--project=", "--", "true"]);
  assert.equal(empty.code, 1);
  assert.match(empty.stderr, /--project requires a non-empty value/u);
  assert.deepEqual(requests, []);
});

test("agent rejects unknown options before contacting the desktop", async (t) => {
  const { home, requests } = await startDesktop(t, secretsReply);
  const result = await runCli(home, [
    "agent",
    "--project=demo",
    "--key=API_KEY",
    "--origin=https://api.example.test",
    "--auth-headr=X-Api-Key",
    "--",
    "true",
  ]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unknown option --auth-headr/u);
  assert.match(result.stderr, /Usage: keyharbor agent/u);
  assert.deepEqual(requests, []);
});

test("agent reports the desktop's reason when a session is not created", async (t) => {
  const { home } = await startDesktop(t, ({ action }) =>
    action === "createAgentSession"
      ? { error: "Synthetic approval denied.", success: false }
      : { success: true }
  );
  const result = await runCli(home, [
    "agent",
    "--project=demo",
    "--key=API_KEY",
    "--origin=https://api.example.test",
    "--",
    "true",
  ]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Synthetic approval denied\./u);
});

test("selectors a command ignores are rejected instead of dropped", async (t) => {
  const { home, requests } = await startDesktop(t, secretsReply);
  const mcp = await runCli(home, ["--env=dev", "mcp", "--secretless"]);
  assert.equal(mcp.code, 1);
  assert.match(mcp.stderr, /--env is not valid for "mcp"/u);
  const vaults = await runCli(home, ["--vault=Work", "vaults"]);
  assert.equal(vaults.code, 1);
  assert.match(vaults.stderr, /--vault is not valid for "vaults"/u);
  const mcpFlag = await runCli(home, ["mcp", "--secretles"]);
  assert.equal(mcpFlag.code, 1);
  assert.match(mcpFlag.stderr, /Usage: keyharbor mcp \[--secretless\]/u);
  assert.deepEqual(requests, []);
});
