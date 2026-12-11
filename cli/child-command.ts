import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

// cmd.exe metacharacters, each escaped with a caret (the set cross-spawn uses).
const CMD_METACHARACTERS = /(?<meta>[()\][%!^"`<>&|;, *?])/gu;

const escapeCmdCommand = (command: string): string =>
  command.replaceAll(CMD_METACHARACTERS, "^$<meta>");

/** Quotes one argument for CommandLineToArgvW, then escapes it for cmd.exe. */
const escapeCmdArgument = (argument: string): string => {
  const quoted = argument
    .replaceAll(/(?<slashes>\\*)"/gu, '$<slashes>$<slashes>\\"')
    .replace(/(?<slashes>\\*)$/u, "$<slashes>$<slashes>");
  return `"${quoted}"`.replaceAll(CMD_METACHARACTERS, "^$<meta>");
};

/** The cmd.exe `/c` payload that runs argv with every argument kept intact. */
export const toWindowsCommandLine = ([command, ...args]: string[]): string =>
  `"${[escapeCmdCommand(command), ...args.map(escapeCmdArgument)].join(" ")}"`;

/**
 * Starts a child command with its arguments passed verbatim and never
 * re-split by a shell. POSIX runs the program directly. Windows routes through
 * cmd.exe so .cmd and .bat programs such as npm resolve, with every argument
 * quoted and escaped so cmd.exe cannot reinterpret it.
 */
export const spawnChildCommand = (
  argv: string[],
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): ChildProcess => {
  if (platform !== "win32") {
    const [command, ...args] = argv;
    return spawn(command, args, { env, shell: false, stdio: "inherit" });
  }
  return spawn(
    process.env.ComSpec ?? "cmd.exe",
    ["/d", "/s", "/c", toWindowsCommandLine(argv)],
    { env, shell: false, stdio: "inherit", windowsVerbatimArguments: true }
  );
};
