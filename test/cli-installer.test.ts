import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";

import {
  checkCli,
  cliLauncherContent,
  installCli,
  installCliOnLaunch,
  isKeyHarborLauncher,
  uninstallCli,
} from "../src/modules/cli-installer";
import type { CliEnvironment } from "../src/modules/cli-installer";

const translate = (key: string) => key;

const setup = (
  t: TestContext,
  platform: NodeJS.Platform = "darwin"
): CliEnvironment & { localBin: string; otherBin: string } => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "keyharbor-cli-"));
  t.after(() => fs.rmSync(homeDir, { force: true, recursive: true }));
  const cliPath = path.join(homeDir, "app", "cli", "keyharbor.js");
  fs.mkdirSync(path.dirname(cliPath), { recursive: true });
  fs.writeFileSync(cliPath, "// synthetic CLI\n");
  const localBin =
    platform === "win32"
      ? path.join(homeDir, "bin")
      : path.join(homeDir, ".local", "bin");
  const otherBin = path.join(homeDir, "other-bin");
  fs.mkdirSync(otherBin, { recursive: true });
  return {
    appData: path.join(homeDir, "AppData", "Roaming"),
    cliPath,
    execPath: "/Applications/KeyHarbor.app/Contents/MacOS/KeyHarbor",
    homeDir,
    localAppData: path.join(homeDir, "AppData", "Local"),
    localBin,
    otherBin,
    pathEnv: otherBin,
    platform,
  };
};

test("launch install writes a marked launcher but never replaces another binary", (t) => {
  const env = setup(t);
  installCliOnLaunch(env);
  const launcher = path.join(env.localBin, "keyharbor");
  assert.equal(fs.readFileSync(launcher, "utf-8"), cliLauncherContent(env));
  assert.equal(isKeyHarborLauncher(launcher), true);

  fs.writeFileSync(launcher, "#!/bin/sh\necho someone else\n");
  installCliOnLaunch(env);
  assert.equal(
    fs.readFileSync(launcher, "utf-8"),
    "#!/bin/sh\necho someone else\n"
  );
});

test("uninstall removes KeyHarbor launchers, including legacy ones, and keeps other binaries", (t) => {
  const env = setup(t);
  fs.mkdirSync(env.localBin, { recursive: true });
  const legacy = path.join(env.localBin, "keyharbor");
  fs.writeFileSync(
    legacy,
    `#!/bin/bash\nELECTRON_RUN_AS_NODE=1 "${env.execPath}" "${env.cliPath}" "$@"`
  );
  const foreign = path.join(env.otherBin, "keyharbor");
  fs.writeFileSync(foreign, "#!/bin/sh\nexec /usr/local/bin/other-tool\n");

  assert.equal(checkCli(env).installed, true);
  const result = uninstallCli(env, translate);

  assert.deepEqual(result, {
    message: "cli.uninstall.success",
    success: true,
  });
  assert.equal(fs.existsSync(legacy), false);
  assert.equal(fs.existsSync(foreign), true);
});

test("uninstall removes only the shell lines KeyHarbor added", (t) => {
  const env = setup(t);
  const zshrc = path.join(env.homeDir, ".zshrc");
  const userLine = `export PATH="${env.localBin}:$PATH" # user`;
  fs.writeFileSync(zshrc, `alias ll="ls -l"\n${userLine}\n`);
  // The user's own entry already covers ~/.local/bin, so install adds nothing.
  installCli(env, translate);
  assert.equal(
    fs.readFileSync(zshrc, "utf-8"),
    `alias ll="ls -l"\n${userLine}\n`
  );

  fs.writeFileSync(zshrc, 'alias ll="ls -l"\n');
  installCli(env, translate);
  assert.match(fs.readFileSync(zshrc, "utf-8"), /# KeyHarbor CLI/u);
  fs.appendFileSync(zshrc, `${userLine}\n`);

  uninstallCli(env, translate);

  assert.equal(
    fs.readFileSync(zshrc, "utf-8"),
    `alias ll="ls -l"\n${userLine}\n`
  );
});

test("Windows uninstall covers the ~/bin launcher written at launch", (t) => {
  const env = setup(t, "win32");
  installCliOnLaunch(env);
  const launcher = path.join(env.localBin, "keyharbor.cmd");
  assert.equal(isKeyHarborLauncher(launcher), true);

  uninstallCli(env, translate);

  assert.equal(fs.existsSync(launcher), false);
});
