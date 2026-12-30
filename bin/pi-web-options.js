"use strict";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isIPv4 } = require("node:net");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseArgs } = require("util");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { wbEnv } = require("./wb-env");

const DEFAULT_HOSTNAME = "127.0.0.1";
const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

const CLI_OPTIONS = {
  port: { type: "string", short: "p" },
  hostname: { type: "string", short: "H" },
  "no-open": { type: "boolean" },
  help: { type: "boolean", short: "h" },
};

function isEnabled(value) {
  return typeof value === "string" && TRUE_VALUES.has(value.trim().toLowerCase());
}

function isLoopbackHostname(hostname) {
  return hostname.toLowerCase() === "localhost" || hostname === "::1" || hostname === "[::1]"
    || (isIPv4(hostname) && hostname.startsWith("127."));
}

function resolveHostname(flag, env) {
  const explicit = flag ?? env.PI_WB_HOSTNAME;
  if (explicit?.trim()) return { hostname: explicit };

  // An inherited bind may have relied on the former web login, even if the
  // password is no longer in the environment.
  const hostname = env.PI_WEB_HOSTNAME || DEFAULT_HOSTNAME;
  if (isLoopbackHostname(hostname)) return { hostname };
  return {
    hostname: DEFAULT_HOSTNAME,
    hostnameWarning: `Warning: Ignoring non-loopback PI_WEB_HOSTNAME and using ${DEFAULT_HOSTNAME}. Pi Web Desktop no longer provides web authentication. Use an SSH tunnel for remote access, or restrict access before setting PI_WB_HOSTNAME or passing --hostname.`,
  };
}

function normalizePort(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw new Error("Port must be a non-negative integer.");
  }

  const port = Number(value);
  if (!Number.isSafeInteger(port) || port > 65535) {
    throw new Error("Port must be between 0 and 65535.");
  }

  return String(port);
}

// Subcommands and their own options. Matched only as the first argument, so a
// bare `pi-wb [options]` still starts the server.
const COMMAND_OPTIONS = {
  version: {},
  status: {},
  stop: { port: { type: "string", short: "p" } },
  open: { port: { type: "string", short: "p" } },
  update: { check: { type: "boolean" } },
};

function getHelpText() {
  return `Usage: pi-wb [command] [options]

Start the Pi Web Desktop server, or run one of the commands below.

Commands:
  version                    Print the installed Pi Web Desktop version (also -v, --version)
  status                     List running Pi Web Desktop servers
  stop [--port <port>]       Stop a running server
  open [--port <port>]       Open a running server in the browser
  update [--check]           Update a global install from the latest GitHub release

Options:
  -p, --port <port>          Server port (default: 30141)
  -H, --hostname <host>      Bind hostname (default: ${DEFAULT_HOSTNAME})
      --no-open              Do not open a browser automatically
  -h, --help                 Show this help message and exit

Environment (PI_WB_* takes precedence over legacy PI_WEB_*):
  PI_WB_PORT                 Default port when --port is omitted (fallback: PORT)
  PI_WB_HOSTNAME             Default hostname when --hostname is omitted
  PI_WEB_HOSTNAME            Legacy fallback for loopback addresses only
  PI_WB_NO_OPEN              Set to 1/true/yes/on to disable browser open
  PI_WB_APP_NAME             PWA manifest name (trimmed; default Pi Web Desktop)
  PI_WB_ALLOWED_HOSTS        Extra exact proxy/custom hostnames, comma-separated
  PI_WB_FRAME_ANCESTORS      Other origins allowed to embed the app, comma-separated
  PI_WB_SKIP_VERSION_CHECK   Set to 1 to disable automatic update checks
  PI_WB_IDLE_TIMEOUT_MS      Session idle timeout in ms (0 disables; default 600000)
  PI_WB_SHUTDOWN_DEADLINE_MS Shutdown wait for extensions in ms (default 5000)
`;
}

function toParseError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const err = new Error(`${message}\nUse --help to see available options.`);
  err.code = "ERR_PARSE_ARGS_UNKNOWN_OPTION";
  return err;
}

// Returns { command: "start", ...launch options } for a bare launch, or
// { command, help, port?, check? } for a subcommand.
function parseCommandLine(args = process.argv.slice(2), env = process.env) {
  const first = args[0];
  const command = first === "-v" || first === "--version" ? "version" : first;
  if (!Object.hasOwn(COMMAND_OPTIONS, command)) {
    return { command: "start", ...parseLaunchOptions(args, env) };
  }

  let values;
  try {
    ({ values } = parseArgs({
      args: args.slice(1),
      options: { ...COMMAND_OPTIONS[command], help: { type: "boolean", short: "h" } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw toParseError(error);
  }
  if (values.help) return { command, help: true };
  return {
    command,
    help: false,
    port: values.port === undefined ? undefined : normalizePort(values.port),
    check: values.check === true,
  };
}

function parseLaunchOptions(args = process.argv.slice(2), env = process.env) {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      args,
      options: CLI_OPTIONS,
      strict: true,
      allowPositionals: true,
    }));
  } catch (error) {
    throw toParseError(error);
  }

  if (values.help) {
    return { help: true };
  }

  if (positionals.length > 0) {
    throw new Error(
      `Unexpected argument(s): ${positionals.join(" ")}\nUse --help to see available options.`,
    );
  }

  return {
    help: false,
    port: normalizePort(values.port ?? wbEnv("PORT", env) ?? env.PORT ?? "30141"),
    ...resolveHostname(values.hostname, env),
    openBrowser: !values["no-open"] && !isEnabled(wbEnv("NO_OPEN", env)),
  };
}

module.exports = { parseCommandLine, parseLaunchOptions, getHelpText, isLoopbackHostname };
