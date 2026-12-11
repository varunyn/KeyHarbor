import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type {
  BridgeResult,
  CliActionResult,
  CliCheckResult,
} from "../project/bridge";
import type { DesktopSettings } from "./desktop-settings";

/** Paths and platform details the CLI launcher is installed against. */
export interface CliEnvironment {
  appData: string | undefined;
  cliPath: string;
  execPath: string;
  homeDir: string;
  localAppData: string | undefined;
  pathEnv: string;
  platform: NodeJS.Platform;
}

type Translate = (key: string, replacements?: Record<string, string>) => string;

interface CliIpcDependencies {
  environment: () => CliEnvironment;
  ipcMain: Pick<Electron.IpcMain, "handle">;
  loadSettings: () => DesktopSettings;
  saveSettings: (settings: DesktopSettings) => BridgeResult;
  translate: Translate;
}

const LAUNCHER_MARKER = "KeyHarbor CLI launcher";
const SHELL_MARKER = "# KeyHarbor CLI";
const MAX_LAUNCHER_BYTES = 4096;
/** Launchers written before the marker existed; matched exactly so other binaries are never removed. */
const LEGACY_LAUNCHERS = [
  /^#!\/bin\/bash\nELECTRON_RUN_AS_NODE=1 "[^"\n]+" "[^"\n]*keyharbor\.js" "\$@"\n?$/u,
  /^@echo off\r?\nset ELECTRON_RUN_AS_NODE=1\r?\n"[^"\r\n]+" "[^"\r\n]*keyharbor\.js" %\*(?:\r?\n)?$/u,
];
const SHELL_CONFIGS = [".zshrc", ".bashrc", ".bash_profile", ".profile"];

const isWindows = (env: CliEnvironment) => env.platform === "win32";
const launcherName = (env: CliEnvironment) =>
  isWindows(env) ? "keyharbor.cmd" : "keyharbor";
const localBinDir = (env: CliEnvironment) =>
  path.join(env.homeDir, ".local", "bin");
/** The directory KeyHarbor creates when no other install location is usable. */
const primaryInstallDir = (env: CliEnvironment) =>
  isWindows(env) ? path.join(env.homeDir, "bin") : localBinDir(env);
const shellPathLine = (env: CliEnvironment) =>
  `export PATH="$PATH:${localBinDir(env)}"`;

const defaultInstallDirs = (env: CliEnvironment): string[] =>
  isWindows(env)
    ? [
        path.join(
          env.localAppData || path.join(env.homeDir, "AppData", "Local"),
          "Microsoft",
          "WindowsApps"
        ),
        path.join(
          env.appData || path.join(env.homeDir, "AppData", "Roaming"),
          "npm"
        ),
        primaryInstallDir(env),
      ]
    : [primaryInstallDir(env)];

const pathDirs = (env: CliEnvironment): string[] =>
  env.pathEnv.split(isWindows(env) ? ";" : ":").filter(Boolean);

/** PATH directories plus KeyHarbor's own install locations, without duplicates. */
const searchDirs = (env: CliEnvironment): string[] => [
  ...new Set([...pathDirs(env), ...defaultInstallDirs(env)]),
];

const findExisting = (env: CliEnvironment, names: string[]): string[] =>
  searchDirs(env)
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) => names.map((name) => path.join(dir, name)))
    .filter((candidate) => fs.existsSync(candidate));

export const cliLauncherContent = (env: CliEnvironment): string =>
  isWindows(env)
    ? `@echo off\nREM ${LAUNCHER_MARKER}\nset ELECTRON_RUN_AS_NODE=1\n"${env.execPath}" "${env.cliPath}" %*\n`
    : `#!/bin/bash\n# ${LAUNCHER_MARKER}\nELECTRON_RUN_AS_NODE=1 "${env.execPath}" "${env.cliPath}" "$@"\n`;

/** True only for a small regular file that KeyHarbor itself generated. */
export const isKeyHarborLauncher = (filePath: string): boolean => {
  try {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.size > MAX_LAUNCHER_BYTES) {
      return false;
    }
    const content = fs.readFileSync(filePath, "utf-8");
    return (
      (content.includes(LAUNCHER_MARKER) &&
        content.includes("ELECTRON_RUN_AS_NODE=1")) ||
      LEGACY_LAUNCHERS.some((pattern) => pattern.test(content))
    );
  } catch {
    return false;
  }
};

const ensureCliExecutable = (env: CliEnvironment) => {
  if (isWindows(env)) {
    return;
  }
  try {
    fs.chmodSync(env.cliPath, 0o755);
  } catch {
    // The launcher runs the script through Electron, so the mode is advisory.
  }
};

/** Writes the launcher unless the target is a file KeyHarbor did not create. */
const writeLauncher = (env: CliEnvironment, dir: string): string | null => {
  const target = path.join(dir, launcherName(env));
  if (fs.existsSync(target) && !isKeyHarborLauncher(target)) {
    return null;
  }
  fs.writeFileSync(target, cliLauncherContent(env));
  if (!isWindows(env)) {
    fs.chmodSync(target, 0o755);
  }
  return target;
};

/** Launch-time install into the primary directory; never overwrites other binaries. */
export const installCliOnLaunch = (env: CliEnvironment): void => {
  try {
    if (!fs.existsSync(env.cliPath)) {
      return;
    }
    ensureCliExecutable(env);
    const dir = primaryInstallDir(env);
    fs.mkdirSync(dir, { recursive: true });
    writeLauncher(env, dir);
  } catch {
    // Launch must continue when the optional CLI launcher cannot be written.
  }
};

const addShellPath = (env: CliEnvironment): boolean => {
  const block = `\n${SHELL_MARKER}\n${shellPathLine(env)}\n`;
  for (const name of SHELL_CONFIGS) {
    const configPath = path.join(env.homeDir, name);
    try {
      if (fs.existsSync(configPath)) {
        if (!fs.readFileSync(configPath, "utf-8").includes(localBinDir(env))) {
          fs.appendFileSync(configPath, block);
        }
        return true;
      }
    } catch {
      // Try the next shell configuration file.
    }
  }
  try {
    const fallback = env.platform === "darwin" ? ".zshrc" : ".bashrc";
    fs.writeFileSync(path.join(env.homeDir, fallback), block.trimStart());
    return true;
  } catch {
    return false;
  }
};

/** Removes only the marker line and the PATH line KeyHarbor wrote after it. */
export const removeShellPath = (env: CliEnvironment): boolean => {
  if (isWindows(env)) {
    return false;
  }
  const exportLine = shellPathLine(env);
  let removed = false;
  for (const name of SHELL_CONFIGS) {
    const configPath = path.join(env.homeDir, name);
    try {
      if (!fs.existsSync(configPath)) {
        continue;
      }
      const lines = fs.readFileSync(configPath, "utf-8").split("\n");
      const kept: string[] = [];
      for (let index = 0; index < lines.length; index += 1) {
        if (lines[index] === SHELL_MARKER && lines[index + 1] === exportLine) {
          // Drop the blank separator KeyHarbor inserted before its block.
          if (kept.at(-1) === "") {
            kept.pop();
          }
          index += 1;
          removed = true;
          continue;
        }
        kept.push(lines[index]);
      }
      if (kept.length !== lines.length) {
        fs.writeFileSync(configPath, kept.join("\n"));
      }
    } catch {
      // Leave unreadable shell configuration files untouched.
    }
  }
  return removed;
};

export const installCli = (
  env: CliEnvironment,
  translate: Translate
): CliActionResult => {
  if (!fs.existsSync(env.cliPath)) {
    return { error: translate("cli.errors.fileNotFound"), success: false };
  }
  ensureCliExecutable(env);
  const homeDirs = pathDirs(env).filter(
    (dir) => dir.includes(env.homeDir) && fs.existsSync(dir)
  );
  const candidates = [...new Set([...defaultInstallDirs(env), ...homeDirs])];
  for (const dir of candidates) {
    try {
      if (dir === primaryInstallDir(env)) {
        fs.mkdirSync(dir, { recursive: true });
      } else if (!fs.existsSync(dir)) {
        continue;
      }
      fs.accessSync(dir, fs.constants.W_OK);
      const target = writeLauncher(env, dir);
      if (!target) {
        continue;
      }
      if (isWindows(env)) {
        return {
          message: translate("cli.install.successAt", { path: target }),
          success: true,
        };
      }
      return {
        message: translate(
          addShellPath(env)
            ? "cli.install.success"
            : "cli.install.successPathSetupFailed"
        ),
        success: true,
      };
    } catch {
      // Try the next candidate directory.
    }
  }
  return { error: translate("cli.errors.noSuitablePath"), success: false };
};

export const checkCli = (env: CliEnvironment): CliCheckResult => {
  try {
    const names = isWindows(env)
      ? ["keyharbor.cmd", "keyharbor.bat", "keyharbor.exe", "keyharbor"]
      : ["keyharbor"];
    const [found] = findExisting(env, names);
    return found ? { installed: true, path: found } : { installed: false };
  } catch {
    return { installed: false };
  }
};

/** Removes KeyHarbor launchers and shell lines; other `keyharbor` files stay. */
export const uninstallCli = (
  env: CliEnvironment,
  translate: Translate
): CliActionResult => {
  let removed = false;
  for (const candidate of findExisting(env, [launcherName(env)])) {
    if (!isKeyHarborLauncher(candidate)) {
      continue;
    }
    try {
      fs.unlinkSync(candidate);
      removed = true;
    } catch {
      // Report the remaining launcher through the not-found message below.
    }
  }
  const shellRemoved = removeShellPath(env);
  return {
    message: translate(
      removed || shellRemoved
        ? "cli.uninstall.success"
        : "cli.uninstall.notFound"
    ),
    success: true,
  };
};

export const cliEnvironmentFor = (cliPath: string): CliEnvironment => ({
  appData: process.env.APPDATA,
  cliPath,
  execPath: process.execPath,
  homeDir: os.homedir(),
  localAppData: process.env.LOCALAPPDATA,
  pathEnv: process.env.PATH || "",
  platform: process.platform,
});

const rememberUninstall = (
  { loadSettings, saveSettings }: CliIpcDependencies,
  cliUninstalledByUser: boolean
) => {
  saveSettings({ ...loadSettings(), cliUninstalledByUser });
};

export const registerCliIpc = (dependencies: CliIpcDependencies): void => {
  const { environment, ipcMain, translate } = dependencies;
  ipcMain.handle("cli:install", () => {
    try {
      const result = installCli(environment(), translate);
      if (result.success) {
        rememberUninstall(dependencies, false);
      }
      return result;
    } catch (error) {
      return { error: error.message, success: false };
    }
  });
  ipcMain.handle("cli:check", () => checkCli(environment()));
  ipcMain.handle("cli:uninstall", () => {
    try {
      rememberUninstall(dependencies, true);
      return uninstallCli(environment(), translate);
    } catch (error) {
      return { error: error.message, success: false };
    }
  });
};
