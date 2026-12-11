#!/usr/bin/env node
"use strict";
import { spawnChildCommand } from "./child-command";
import {
  getCommandArguments,
  parseArguments,
  parseCommandOptions,
} from "./keyharbor-arguments";
import { showHelp } from "./keyharbor-help";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const keyHarborClient = require("./keyharbor-client");
const agentProxyClient = require("./agent-proxy-client");

const { KEYHARBOR_DIR, sendRequest } = keyHarborClient;
interface ChildExit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

type SecretView = { value?: string | null } | string;
const parsed = parseArguments(process.argv.slice(2));
const { vaultName } = parsed;
const { environmentName } = parsed;
const { args } = parsed;
const [command] = args;

const AGENT_USAGE =
  "Usage: keyharbor agent --project=<name> --key=<key> --origin=https://api.example.com [--auth-header=<header>] [--auth-prefix=<prefix>] -- <command> [args...]";
const RUN_USAGE =
  "Usage: keyharbor run --project=<name> [--env=<name>] -- <command> [args...]";

// Selectors each command honors; any other supplied selector is an error
// rather than being silently ignored.
const COMMAND_SELECTORS = new Map<string, readonly string[]>(
  Object.entries({
    agent: ["--vault", "--env"],
    create: ["--vault"],
    environments: ["--vault"],
    get: ["--vault", "--env"],
    list: ["--vault"],
    mcp: [],
    run: ["--vault", "--env"],
    set: ["--vault", "--env"],
    vaults: [],
  })
);

const getUnsupportedSelector = (): string | null => {
  const supported = COMMAND_SELECTORS.get(command);
  if (!supported) {
    return null;
  }
  if (vaultName && !supported.includes("--vault")) {
    return "--vault";
  }
  if (environmentName && !supported.includes("--env")) {
    return "--env";
  }
  return null;
};

const withVault = (data) => (vaultName ? { ...data, vaultName } : data);
const withSelectors = (data) => ({
  ...withVault(data),
  ...(environmentName ? { environmentName } : {}),
});

const failUsage = (message: string, usage: string) => {
  console.error(`Error: ${message}`);
  console.error(usage);
  process.exitCode = 1;
};

const exitCodeOf = (exit: ChildExit): number =>
  exit.signal || typeof exit.code !== "number" ? 1 : exit.code;

// eslint-disable-next-line complexity -- This handler owns approval, child lifetime, revocation, and CA cleanup.
const handleAgent = async () => {
  const {
    options,
    operands,
    error: optionsError,
  } = parseCommandOptions(
    getCommandArguments(parsed),
    ["project", "key", "origin", "auth-header", "auth-prefix"],
    ["auth-prefix"]
  );
  if (optionsError) {
    failUsage(optionsError, AGENT_USAGE);
    return;
  }
  if (operands.length > 0 || parsed.childArgs.length === 0) {
    failUsage("agent runs a command given after --.", AGENT_USAGE);
    return;
  }
  const projectName = options.get("project");
  const key = options.get("key");
  const origin = options.get("origin");
  if (!projectName || !key || !origin) {
    failUsage(
      "agent requires --project, --key, and --origin before --.",
      AGENT_USAGE
    );
    return;
  }
  let originUrl;
  try {
    originUrl = agentProxyClient.parseAgentOrigin(origin);
  } catch {
    failUsage(
      "--origin must be an HTTPS origin, such as https://api.example.com.",
      AGENT_USAGE
    );
    return;
  }
  const request = {
    key,
    origin: originUrl.origin,
    projectName,
    ...(environmentName ? { environmentName } : {}),
    ...(vaultName ? { vaultName } : {}),
    ...(options.has("auth-header")
      ? { authHeader: options.get("auth-header") }
      : {}),
    ...(options.has("auth-prefix")
      ? { authPrefix: options.get("auth-prefix") }
      : {}),
  };
  let session;
  let directory;
  let child;
  const signalHandlers = new Map();
  try {
    session = await agentProxyClient.createAgentSession(sendRequest, request);
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "keyharbor-agent-"));
    fs.chmodSync(directory, 0o700);
    const caPath = agentProxyClient.writePublicCa(
      directory,
      session.caCertificate
    );
    const env = agentProxyClient.createAgentEnvironment(session);
    agentProxyClient.addCaEnvironment(env, caPath);
    env[key] = session.placeholder;
    child = spawnChildCommand(parsed.childArgs, env);
    const forwardSignal = (signal) => {
      child?.kill(signal);
      const killTimer = setTimeout(() => child?.kill("SIGKILL"), 5000);
      killTimer.unref();
    };
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      const handler = () => forwardSignal(signal);
      signalHandlers.set(signal, handler);
      process.on(signal, handler);
    }
    // eslint-disable-next-line promise/avoid-new -- ChildProcess exposes close/error events.
    const exit = await new Promise<ChildExit>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code, signal) => resolve({ code, signal }));
    });
    process.exitCode = exitCodeOf(exit);
  } catch (error) {
    console.error(
      `Error: ${error instanceof Error ? error.message : "Agent command failed."}`
    );
    process.exitCode = 1;
  } finally {
    for (const [signal, handler] of signalHandlers) {
      process.off(signal, handler);
    }
    if (session?.sessionId) {
      await agentProxyClient.closeAgentSession(sendRequest, session.sessionId);
    }
    if (directory) {
      fs.rmSync(directory, { force: true, recursive: true });
    }
  }
};

/** The child argv: everything after `--`, or the legacy operands without it. */
const getRunCommand = (operands: string[]): string[] | null => {
  if (parsed.separatorIndex === -1) {
    return operands;
  }
  return operands.length === 0 ? parsed.childArgs : null;
};

// Status lines go to stderr so stdout carries only the child's output.
const handleRun = async () => {
  const {
    options,
    operands,
    error: optionsError,
  } = parseCommandOptions(getCommandArguments(parsed), ["project"]);
  if (optionsError) {
    failUsage(optionsError, RUN_USAGE);
    return;
  }
  const projectName = options.get("project");
  if (!projectName) {
    failUsage("--project is required.", RUN_USAGE);
    return;
  }
  const commandToRun = getRunCommand(operands);
  if (!commandToRun?.length) {
    failUsage(
      commandToRun ? "No command to run." : "Unexpected arguments before --.",
      RUN_USAGE
    );
    return;
  }
  const vaultLabel = vaultName ? ` (vault: ${vaultName})` : "";
  const environmentLabel = environmentName
    ? `, environment "${environmentName}"`
    : "";
  console.error(
    `Requesting approval for secrets from project "${projectName}"${environmentLabel}${vaultLabel}...`
  );
  const response = await sendRequest(
    "getAllSecrets",
    withSelectors({ projectName })
  );
  if (!response.success) {
    console.error(`Error: ${response.error}`);
    process.exitCode = 1;
    return;
  }
  const secrets: Record<string, SecretView> = response.data || {};
  const approvedCount = Object.keys(secrets).length;
  if (approvedCount === 0) {
    console.error(
      `No secrets found in project "${projectName}". Running command without environment variables...`
    );
  } else {
    console.error(`${approvedCount} secret(s) approved.`);
  }
  const env = { ...process.env };
  for (const [key, secret] of Object.entries(secrets)) {
    env[key] = String(
      secret && typeof secret === "object" && Object.hasOwn(secret, "value")
        ? (secret.value ?? "")
        : (secret ?? "")
    );
  }
  console.error(`Running command: ${commandToRun.join(" ")}`);
  const child = spawnChildCommand(commandToRun, env);
  // eslint-disable-next-line promise/avoid-new -- ChildProcess exposes close/error events.
  const exit = await new Promise<ChildExit>((resolve, reject) => {
    child.once("error", (spawnError) =>
      reject(new Error(`Failed to start command: ${spawnError.message}`))
    );
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
  process.exitCode = exitCodeOf(exit);
};
const requestData = async (action: string, data: Record<string, string>) => {
  const response = await sendRequest(action, data);
  if (!response.success) {
    throw new Error(response.error);
  }
  return response.data;
};

const handleGet = async () => {
  if (args.length < 3) {
    console.error("Usage: keyharbor get <project> <key>");
    process.exit(1);
  }
  const [projectName, key] = args.slice(1);
  const secret = await requestData(
    "getSecret",
    withSelectors({ key, projectName })
  );
  console.log(secret?.value ?? secret);
};

const handleSet = async () => {
  if (args.length < 4) {
    console.error("Usage: keyharbor set <project> <key> <value>");
    process.exit(1);
  }
  const [projectName, key, value] = args.slice(1);
  await requestData("setSecret", withSelectors({ key, projectName, value }));
  const environmentLabel = environmentName
    ? ` in environment "${environmentName}"`
    : "";
  console.log(
    `Secret "${key}" set successfully in project "${projectName}"${environmentLabel}`
  );
};

const handleEnvironments = async () => {
  if (args.length < 2) {
    console.error("Usage: keyharbor environments <project>");
    process.exit(1);
  }
  const [projectName] = args.slice(1);
  const environments = await requestData(
    "listEnvironments",
    withVault({ projectName })
  );
  if (!Array.isArray(environments) || environments.length === 0) {
    console.log(`No environments found in project "${projectName}"`);
    return;
  }
  console.log(`Environments in project "${projectName}":`);
  for (const environment of environments) {
    const defaultMarker = environment.isDefault ? " (default)" : "";
    console.log(
      `  ${environment.name}${defaultMarker} — ${environment.secretCount} secret(s)`
    );
  }
};

const handleVaults = async () => {
  const vaults = await requestData("listVaults", {});
  if (vaults.length === 0) {
    console.log("No vaults found");
    return;
  }
  console.log("Vaults:");
  for (const vault of vaults) {
    const offlineMarker = vault.status === "offline" ? " (offline)" : "";
    console.log(`  ${vault.name}${offlineMarker} — ${vault.path}`);
  }
};

const handleCreate = async () => {
  if (args.length < 2) {
    console.error("Usage: keyharbor create <project>");
    process.exit(1);
  }
  const [projectName] = args.slice(1);
  const project = await requestData(
    "createProject",
    withVault({ projectName })
  );
  if (project?.created === false) {
    console.log(`Project "${projectName}" already exists`);
  } else {
    console.log(`Project "${projectName}" created successfully`);
  }
};

const handleList = async () => {
  const projects = await requestData("listProjects", withVault({}));
  if (projects.length === 0) {
    console.log("No projects found");
    return;
  }
  console.log("Projects:");
  for (const project of projects) {
    const environmentLabel = Number.isInteger(project.environmentCount)
      ? `, ${project.environmentCount} environment(s)`
      : "";
    console.log(
      `  ${project.name} (${project.secretCount} secrets${environmentLabel})`
    );
  }
};
const main = async () => {
  if (parsed.error) {
    console.error(`Error: ${parsed.error}`);
    process.exit(1);
  }
  if (["help", "--help", "-h"].includes(command)) {
    showHelp();
    return;
  }
  const unsupportedSelector = getUnsupportedSelector();
  if (unsupportedSelector) {
    console.error(
      `Error: ${unsupportedSelector} is not valid for "${command}".${command === "mcp" ? " MCP tools take vaultName and environmentName per call." : ""}`
    );
    process.exit(1);
  }
  if (command === "mcp") {
    const mcpArgs = args.slice(1);
    if (mcpArgs.some((arg) => arg !== "--secretless")) {
      console.error("Usage: keyharbor mcp [--secretless]");
      process.exit(1);
    }
    const { runKeyHarborMcpServer } = await import("./keyharbor-mcp.mjs");
    runKeyHarborMcpServer(mcpArgs.length > 0);
    return;
  }
  if (!fs.existsSync(KEYHARBOR_DIR)) {
    console.error(
      "Error: KeyHarbor is not set up. Please run the GUI application first."
    );
    process.exit(1);
  }
  switch (command) {
    case "agent": {
      await handleAgent();
      break;
    }
    case "run": {
      await handleRun();
      break;
    }
    case "get": {
      await handleGet();
      break;
    }
    case "set": {
      await handleSet();
      break;
    }
    case "create": {
      await handleCreate();
      break;
    }
    case "list": {
      await handleList();
      break;
    }
    case "environments": {
      await handleEnvironments();
      break;
    }
    case "vaults": {
      await handleVaults();
      break;
    }
    default: {
      console.error(`Unknown command: ${command}`);
      showHelp();
      process.exit(1);
    }
  }
};
process.on("uncaughtException", (error) => {
  console.error(`Uncaught exception: ${error.message}`);
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  console.error(`Unhandled rejection: ${reason}`);
  process.exit(1);
});
if (require.main === module) {
  (async () => {
    try {
      await main();
    } catch (error) {
      console.error(`Error: ${error.message}`);
      process.exit(1);
    }
  })();
}
