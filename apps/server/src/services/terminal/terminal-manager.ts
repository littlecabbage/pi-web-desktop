import { homedir } from "node:os";
import type { IPty } from "node-pty";
import { getPowerShellConfig } from "@earendil-works/pi-coding-agent";
import { sanitizeProjectCommandEnvironment } from "@pi-web-desktop/pi-runtime/tools/project-command-env";
import { openTerminal } from "@pi-web-desktop/core/terminal/manager";

export {
  getTerminalCwd, getTerminalStats, hasTerminal, killTerminal, resizeTerminal,
  subscribeTerminal, terminalChecks, TERMINAL_RECONNECT_MS, writeTerminal, type TerminalEvent,
} from "@pi-web-desktop/core/terminal/manager";

/**
 * A new terminal's environment: the server's own, without the host runtime
 * variables agent bash drops (ADR 0001: the service PORT, NODE_ENV,
 * NEXT_*, legacy credentials), as a UTF-8 color terminal.
 */
export function shellEnvironment(
  processEnv: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const env: Record<string, string> = {};
  const sanitized = sanitizeProjectCommandEnvironment(processEnv, platform);
  for (const [key, value] of Object.entries(sanitized)) {
    if (value !== undefined) env[key] = value;
  }
  env.TERM = "xterm-256color";
  env.COLORTERM = "truecolor";
  // Windows shells (Git Bash / MSYS2, cmd, PowerShell) otherwise inherit the
  // system ANSI codepage (e.g. GBK on zh-CN) and mangle non-ASCII filenames.
  if (!processEnv.LANG && !processEnv.LC_ALL && !processEnv.LC_CTYPE) env.LANG = "C.UTF-8";
  return env;
}

/**
 * A new terminal's shell. Windows: PowerShell as pi's `powershell` tool resolves it (PowerShell 7,
 * then Windows PowerShell; `where` keeps a Store install's WindowsApps alias), else ComSpec / cmd.
 */
export function terminalShell(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  powerShell: () => { shell: string } = getPowerShellConfig,
): { file: string; args: string[] } {
  if (platform !== "win32") return { file: env.SHELL || "/bin/sh", args: ["-l"] };
  try {
    return { file: powerShell().shell, args: [] };
  } catch {
    return { file: env.ComSpec ?? "cmd.exe", args: [] };
  }
}

function spawnPty(cwd: string, cols: number, rows: number): IPty {
  let spawn: typeof import("node-pty").spawn;
  try {
    // Load inside creation so native module failures reach the API's JSON error handler.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ({ spawn } = require("node-pty") as typeof import("node-pty"));
  } catch (error) {
    throw new Error(
      `Cannot load the node-pty native terminal module for ${process.platform}-${process.arch}. ` +
      "The binary may be missing or incompatible. In the pi-web installation directory " +
      "(the npx cache directory when using npx), run: npm rebuild node-pty --build-from-source --ignore-scripts=false --foreground-scripts. " +
      "On Debian/Ubuntu, install build tools first: sudo apt-get install -y python3 build-essential. " +
      `Then restart pi-web. Original error: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  const shell = terminalShell();
  return spawn(shell.file, shell.args, {
    name: "xterm-256color",
    cols,
    rows,
    cwd: cwd || homedir(),
    env: shellEnvironment(),
  });
}

export function createTerminal(cwd: string, cols: number, rows: number, id?: string): string {
  return openTerminal(spawnPty, cwd, cols, rows, id);
}
