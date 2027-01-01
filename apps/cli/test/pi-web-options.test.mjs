import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { getHelpText, parseCommandLine, parseLaunchOptions } = require("../../../bin/pi-web-options.js");
const cliPath = fileURLToPath(new URL("../../../bin/pi-web.js", import.meta.url));

test("opens the browser by default", () => {
  assert.deepEqual(parseLaunchOptions([], {}), {
    help: false,
    port: "30141",
    hostname: "127.0.0.1",
    openBrowser: true,
  });
});

test("supports --help and -h without starting the server", () => {
  assert.deepEqual(parseLaunchOptions(["--help"], {}), { help: true });
  assert.deepEqual(parseLaunchOptions(["-h"], {}), { help: true });
  assert.match(getHelpText(), /Usage: pi-web-desktop/);
  assert.match(getHelpText(), /--port/);
  assert.match(getHelpText(), /--hostname/);
  assert.match(getHelpText(), /PI_WEB_HOSTNAME.*loopback/);
  assert.match(getHelpText(), /--no-open/);
  assert.match(getHelpText(), /PI_WEB_DESKTOP_SKIP_VERSION_CHECK/);
  assert.match(getHelpText(), /PI_WEB_DESKTOP_IDLE_TIMEOUT_MS/);
  assert.match(getHelpText(), /PI_WEB_DESKTOP_APP_NAME/);
});

test("rejects unknown options with a help hint", () => {
  assert.throws(
    () => parseLaunchOptions(["--unknown-flag"], {}),
    /Use --help to see available options/,
  );
});

test("rejects unexpected positional arguments", () => {
  assert.throws(
    () => parseLaunchOptions(["start"], {}),
    /Unexpected argument/,
  );
});

test("CLI writes help and parse errors before exiting", () => {
  const help = spawnSync(process.execPath, [cliPath, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: pi-web-desktop/);
  assert.match(help.stdout, /PI_WEB_DESKTOP_APP_NAME/);

  const invalid = spawnSync(process.execPath, [cliPath, "--unknown-flag"], {
    encoding: "utf8",
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Use --help to see available options/);
});

test("supports the no-open CLI option", () => {
  assert.equal(parseLaunchOptions(["--no-open"], {}).openBrowser, false);
});

test("supports truthy PI_WEB_NO_OPEN values", () => {
  for (const value of ["1", "true", "TRUE", "yes", "on"]) {
    assert.equal(parseLaunchOptions([], { PI_WEB_NO_OPEN: value }).openBrowser, false);
  }
});

test("does not disable browser opening for false PI_WEB_NO_OPEN values", () => {
  for (const value of ["0", "false", "off", ""]) {
    assert.equal(parseLaunchOptions([], { PI_WEB_NO_OPEN: value }).openBrowser, true);
  }
});

test("flags beat PI_WEB_DESKTOP_*, then PI_WEB_* and PORT", () => {
  const legacy = { PI_WEB_HOSTNAME: "localhost", PI_WEB_PORT: "1111", PI_WEB_NO_OPEN: "1", PORT: "3333" };
  const both = { ...legacy, PI_WEB_DESKTOP_HOSTNAME: "current", PI_WEB_DESKTOP_PORT: "2222", PI_WEB_DESKTOP_NO_OPEN: "0" };
  assert.equal(parseLaunchOptions([], { PORT: "3333" }).port, "3333");
  assert.deepEqual(parseLaunchOptions([], legacy), { help: false, hostname: "localhost", port: "1111", openBrowser: false });
  assert.deepEqual(parseLaunchOptions([], both), { help: false, hostname: "current", port: "2222", openBrowser: true });
  assert.deepEqual(parseLaunchOptions(["-H", "flag", "-p", "0", "--no-open"], both),
    { help: false, hostname: "flag", port: "0", openBrowser: false });
  assert.throws(() => parseLaunchOptions([], { ...both, PI_WEB_DESKTOP_PORT: "bad" }), /Port must be/);
});

test("preserves port and hostname options", () => {
  assert.deepEqual(
    parseLaunchOptions(["-p", "8080", "-H", "0.0.0.0"], {}),
    {
      help: false,
      port: "8080",
      hostname: "0.0.0.0",
      openBrowser: true,
    },
  );
});

test("rejects port values that could inject cmd arguments", () => {
  assert.throws(
    () => parseLaunchOptions(["-p", "30141&whoami"], {}),
    /Port must be a non-negative integer/,
  );
  assert.throws(
    () => parseLaunchOptions([], { PORT: "30141&whoami" }),
    /Port must be a non-negative integer/,
  );
});

test("keeps legacy loopback binds without trusting the ambient system HOSTNAME", () => {
  assert.equal(parseLaunchOptions([], { HOSTNAME: "container-id" }).hostname, "127.0.0.1");
  for (const hostname of ["127.0.0.1", "127.0.0.2", "localhost", "LOCALHOST", "::1", "[::1]"]) {
    const options = parseLaunchOptions([], { PI_WEB_HOSTNAME: hostname });
    assert.equal(options.hostname, hostname);
    assert.equal(options.hostnameWarning, undefined);
  }
});

test("never inherits a remote bind from PI_WEB_HOSTNAME, with or without an old password", () => {
  for (const hostname of ["0.0.0.0", "::", "[::]", "192.0.2.10", "legacy.example", "127.0.0.1.example"]) {
    for (const credentials of [{}, { PI_WEB_PASSWORD: "obsolete-secret" }]) {
      const options = parseCommandLine([], {
        PI_WEB_HOSTNAME: hostname, PI_WEB_PORT: "8080", PI_WEB_NO_OPEN: "1", ...credentials,
      });
      assert.equal(options.hostname, "127.0.0.1", hostname);
      assert.equal(options.port, "8080");
      assert.equal(options.openBrowser, false);
      assert.match(options.hostnameWarning, /PI_WEB_HOSTNAME/);
      assert.match(options.hostnameWarning, /127\.0\.0\.1/);
      assert.match(options.hostnameWarning, /authentication/);
      assert.match(options.hostnameWarning, /PI_WEB_DESKTOP_HOSTNAME/);
      assert.match(options.hostnameWarning, /--hostname/);
      assert.doesNotMatch(options.hostnameWarning, /obsolete-secret/);
    }
  }
});

test("a current hostname or flag overrides a legacy remote bind even at the same address", () => {
  const legacy = { PI_WEB_HOSTNAME: "0.0.0.0", PI_WEB_PASSWORD: "obsolete-secret" };
  const container = { ...legacy, PI_WEB_DESKTOP_HOSTNAME: "0.0.0.0", PI_WEB_DESKTOP_NO_OPEN: "1" };
  assert.deepEqual(parseLaunchOptions([], container), {
    help: false, hostname: "0.0.0.0", port: "30141", openBrowser: false,
  });
  assert.deepEqual(parseLaunchOptions(["--hostname", "0.0.0.0"], legacy), {
    help: false, hostname: "0.0.0.0", port: "30141", openBrowser: true,
  });
  assert.deepEqual(parseLaunchOptions(["-H", "127.0.0.1"], container), {
    help: false, hostname: "127.0.0.1", port: "30141", openBrowser: false,
  });
});
