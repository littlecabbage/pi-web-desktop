import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { withWorkspaceRoutes } from "../tests/contracts/standalone-workspace.mjs";
import { testEnvironment } from "../tests/production-cli.mjs";
import { chromium } from "playwright";
import { showSidebarFiles, showSidebarSessions } from "./sidebar.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const installed = process.env.E2E_SERVER_DIR && resolve(process.env.E2E_SERVER_DIR);
assert.ok(installed || !existsSync(join(root, ".next/dev/lock")), "Run in a checkout without an active dev server");
const artifacts = mkdtempSync(join(tmpdir(), "pi-web-terminal-e2e-"));
console.log(`Artifacts: ${artifacts}`);
const agentDir = join(artifacts, "agent");
const workspace = join(artifacts, "workspace-a");
const otherWorkspace = join(artifacts, "workspace-b");
mkdirSync(join(agentDir, "sessions", "test"), { recursive: true });
mkdirSync(workspace);
mkdirSync(otherWorkspace);
writeFileSync(join(workspace, "note.txt"), "File viewer fixture\n");
const timestamp = "2026-09-05T00:00:00.000Z";
for (const [id, cwd, name] of [
  ["terminal-a1", workspace, "Terminal session one"],
  ["terminal-a2", workspace, "Terminal session two"],
  ["terminal-b1", otherWorkspace, "Other workspace session"],
]) {
  writeFileSync(join(agentDir, "sessions", "test", `${id}.jsonl`), [
    { type: "session", version: 3, id, timestamp, cwd },
    { type: "session_info", id: "name", parentId: null, timestamp, name },
    { type: "message", id: "message", parentId: "name", timestamp, message: { role: "user", content: `${name} message` } },
  ].map((entry) => JSON.stringify(entry)).join("\n") + "\n");
}

const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const log = createWriteStream(join(artifacts, "server.log"));
const env = {
  ...testEnvironment(artifacts), PI_CODING_AGENT_DIR: agentDir,
  HISTFILE: process.platform === "win32" ? "NUL" : "/dev/null", BASH_SILENCE_DEPRECATION_WARNING: "1",
  SHELL: process.platform === "win32" ? process.env.SHELL : "/bin/bash",
};
const entry = installed ? [join(installed, "bin/pi-web.js"), "--no-open"] : [join(root, "node_modules/next/dist/bin/next"), "dev"];
const server = spawn(process.execPath, [...entry, "-H", "127.0.0.1", "-p", String(port)], {
  cwd: installed || root,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.pipe(log, { end: false });
server.stderr.pipe(log, { end: false });
const serverExit = once(server, "exit");
let browser;
try {
  for (let i = 0; ; i++) {
    const response = await fetch(`${base}/api/sessions`).catch(() => null);
    if (response?.ok) break;
    assert.ok(i < 120 && server.exitCode === null, "Server did not become ready");
    await delay(500);
  }
  await withWorkspaceRoutes(base, env, exercise, log);
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await serverExit;
  log.end();
}

async function exercise(base) {
  browser = await chromium.launch({ channel: process.env.PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL || "chrome" });
  // E2E_ONLY=touch-paste runs only that part.
  const only = process.env.E2E_ONLY?.split(",");
  for (const viewport of only && !only.includes("basic") ? [] : [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [];
    const created = new Set();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/terminal" && request.method() === "POST") created.add(request.postDataJSON().id);
    });
    const ready = () => page.locator(".terminal-panel:visible .is-ready").waitFor();
    const text = () => page.locator(".terminal-panel:visible .xterm-rows").innerText();
    // xterm replaces its character spans asynchronously after a font change/refit.
    const expectFontWeight = (weight, bold = false) => page.waitForFunction(({ weight, bold }) => {
      const panel = [...document.querySelectorAll(".terminal-panel")].find((element) => element.getBoundingClientRect().width > 0);
      const character = panel?.querySelector(`.xterm-rows span${bold ? ".xterm-bold" : ":not(.xterm-bold)"}`);
      return character && getComputedStyle(character).fontWeight === String(weight);
    }, { weight, bold });
    const run = async (command) => {
      await page.locator(".terminal-panel:visible .xterm-helper-textarea").focus();
      await page.keyboard.type(command);
      await page.keyboard.press("Enter");
    };
    const waitOutput = (pattern) => page.waitForFunction((source) => {
      const panel = [...document.querySelectorAll(".terminal-panel")].find((element) => element.getBoundingClientRect().width > 0);
      return new RegExp(source).test(panel?.querySelector(".xterm-rows")?.textContent ?? "");
    }, pattern);
    const showSidebar = async () => {
      const button = page.getByRole("button", { name: "Show sidebar", exact: true });
      if (await button.count()) await button.click();
    };
    const desktop = viewport.width > 640;
    const filesPanel = page.locator("#session-sidebar-panel-files");
    const dock = page.locator("[data-terminal-dock]");
    const controls = page.locator(".chat-input-controls");
    const openTerminal = async () => {
      if (!desktop) {
        await showSidebar();
        await showSidebarFiles(page);
      }
      await (desktop ? controls : filesPanel).getByRole("button", { name: "Open workspace terminal", exact: true }).click();
    };
    const showPanel = () => desktop ? openTerminal() : page.getByRole("button", { name: "Show file panel", exact: true }).click();
    const hidePanel = async () => {
      if (desktop) {
        if (await dock.isVisible()) await dock.getByRole("button", { name: "Hide terminal", exact: true }).click();
        return;
      }
      const button = page.locator("#file-panel").getByRole("button", { name: "Hide file panel", exact: true, includeHidden: true });
      if (await button.getAttribute("aria-expanded") === "true") await button.click();
    };
    const openAppearanceSettings = async () => {
      await hidePanel();
      await showSidebar();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("navigation", { name: "Settings" })
        .getByRole("button", { name: "Appearance & theme", exact: true }).click();
    };
    try {
      await page.goto(`${base}/?session=terminal-a1`);
      await page.getByText("Terminal session one message", { exact: true }).waitFor();
      await openTerminal();
      await ready();
      await run("export PR695_TOKEN=alive; printf '\\nTOKEN:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      await waitOutput("TOKEN:alive:[0-9]+");
      const pid = (await text()).match(/TOKEN:alive:(\d+)/)[1];
      const [id] = created;
      assert.equal(created.size, 1);

      // A font change refits an existing xterm without restarting its shell or SSE.
      const fontConnections = [];
      const trackFontConnections = (request) => {
        if (/\/api\/terminal(?:$|\/events)/.test(new URL(request.url()).pathname)) fontConnections.push(request.url());
      };
      page.on("request", trackFontConnections);
      if (desktop) {
        // Moving the same dock must preserve the DOM, the process and its event stream.
        const terminal = await dock.locator(".xterm").elementHandle();
        const composer = page.locator(".chat-input-textarea:visible");
        await page.locator('[data-terminal-dock="bottom"]').waitFor();
        const below = await dock.boundingBox();
        const input = await composer.boundingBox();
        assert.ok(below.y >= input.y + input.height, "terminal starts below the composer");
        await dock.getByRole("button", { name: "Dock terminal on the right" }).click();
        await page.locator('[data-terminal-dock="right"]').waitFor();
        const beside = await dock.boundingBox();
        const narrow = await composer.boundingBox();
        assert.ok(beside.x >= narrow.x + narrow.width, "terminal moves to the right of the composer");
        await run("printf '\\nDOCK:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
        await waitOutput(`DOCK:alive:${pid}`);
        await dock.getByRole("button", { name: "Dock terminal at the bottom" }).click();
        await page.locator('[data-terminal-dock="bottom"]').waitFor();
        await controls.getByRole("button", { name: "Hide terminal", exact: true }).click();
        await dock.waitFor({ state: "hidden" });
        await openTerminal();
        await ready();
        assert.ok(await terminal.evaluate((el) => el.isConnected), "xterm remains mounted");
        await terminal.dispose();
        assert.deepEqual(fontConnections, [], "docking and hiding keep the shell and stream");
      }
      await openAppearanceSettings();
      await page.getByRole("textbox", { name: "Monospace font", exact: true }).fill("monospace");
      await page.getByRole("slider", { name: "Monospace font weight", exact: true }).fill("600");
      await page.keyboard.press("Escape");
      if (viewport.width <= 640) {
        await page.locator(".sidebar-overlay-backdrop").click({ position: { x: viewport.width - 5, y: 100 } });
      }
      await showPanel();
      await ready();
      assert.match(await page.locator(".terminal-panel:visible .xterm-rows").evaluate((el) => getComputedStyle(el).fontFamily), /^monospace,/);
      await expectFontWeight(600);
      await run("printf '\\nFONT:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      await waitOutput(`FONT:alive:${pid}`);
      await run("printf '\\033[1mBOLD_FONT\\033[0m\\n'");
      await expectFontWeight(700, true);
      page.off("request", trackFontConnections);
      assert.deepEqual(fontConnections, [], "Font changes must not recreate terminals or reconnect streams");

      await hidePanel();
      await showSidebar();
      if (!desktop) await showSidebarFiles(page);
      await filesPanel.getByText("note.txt", { exact: true }).click();
      await page.getByText("File viewer fixture", { exact: true }).waitFor();
      assert.equal(await page.locator(".terminal-panel").count(), 1);
      assert.equal(await page.locator(".terminal-panel").isVisible(), false);
      if (desktop) {
        await openTerminal();
        await ready();
        await page.locator("[data-workspace-viewer]:visible").waitFor();
        await page.locator("[data-workspace-bar]").getByRole("button", { name: "Session", exact: true }).click();
      } else {
        await page.getByRole("tab", { name: "Terminal: workspace-a", exact: true }).click();
        await ready();
      }
      await hidePanel();
      await showSidebar();
      await showSidebarSessions(page);
      await page.getByText("Terminal session two", { exact: true }).click();
      await showPanel();
      await run("printf '\\nSESSION:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      await waitOutput(`SESSION:alive:${pid}`);

      // The terminal's own theme swaps xterm's palette in place and survives a reload.
      const terminalBackground = () => page.locator(".terminal-panel:visible .xterm-viewport").evaluate((el) => getComputedStyle(el).backgroundColor);
      const appTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      await page.getByRole("button", { name: "Switch terminal to light theme", exact: true }).click();
      await page.locator('.terminal-panel:visible[data-terminal-theme="light"]').waitFor();
      assert.equal(await terminalBackground(), "rgb(251, 251, 252)");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), appTheme);
      await run("printf '\\nTHEME:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      await waitOutput(`THEME:alive:${pid}`);

      // A program that asks the terminal a question and reads the answer, as vim does when it starts.
      await run("printf '\\033[>c'; read -rs -d c -t 5; printf '\\nQUERY:%s\\n' done");
      await waitOutput("QUERY:done");

      await page.reload();
      await ready();
      await expectFontWeight(600);
      await page.locator('.terminal-panel:visible[data-terminal-theme="light"]').waitFor();
      assert.equal(await terminalBackground(), "rgb(251, 251, 252)");
      await page.getByRole("button", { name: "Switch terminal to dark theme", exact: true }).click();
      assert.equal(await terminalBackground(), "rgb(17, 19, 24)");
      assert.equal(await page.evaluate(() => localStorage.getItem("pi-web:terminal-theme")), "dark");
      await run("printf '\\nREFRESH:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      // The history drawn after the reload holds the question asked above. Its answer typed at
      // the prompt would have joined this command, which then never prints its line.
      await waitOutput(`REFRESH:alive:${pid}`);
      assert.doesNotMatch(await text(), /0;276;0c/, "replayed history must not type terminal answers at the prompt");
      assert.equal(created.size, 1, "refresh must reconnect, not create");

      await context.setOffline(true);
      await page.locator(".terminal-panel:visible .is-connecting").waitFor();
      await context.setOffline(false);
      await ready();
      await run("printf '\\nRECONNECT:%s:%s\\n' \"$PR695_TOKEN\" \"$$\"");
      await waitOutput(`RECONNECT:alive:${pid}`);
      assert.equal(((await text()).match(new RegExp(`REFRESH:alive:${pid}`, "g")) ?? []).length, 1, "reconnect must not replay delivered output");

      // The chat font size also sets the live terminal's (14px at its default) and refits the PTY.
      const xtermFontSize = () => page.locator(".terminal-panel:visible .xterm-rows").evaluate((el) => getComputedStyle(el).fontSize);
      const ptyColumns = async (label) => {
        await run(`printf '\\n${label}:%s\\n' "$(stty size)"`);
        await waitOutput(`${label}:[0-9]+ [0-9]+`);
        return Number((await text()).match(new RegExp(`${label}:\\d+ (\\d+)`))[1]);
      };
      assert.equal(await xtermFontSize(), "14px");
      const columnsBefore = await ptyColumns("COLS_BEFORE");
      fontConnections.length = 0;
      page.on("request", trackFontConnections);
      await openAppearanceSettings();
      await page.getByRole("slider", { name: "Chat & terminal font size", exact: true }).fill("18");
      await page.keyboard.press("Escape");
      if (viewport.width <= 640) {
        await page.locator(".sidebar-overlay-backdrop").click({ position: { x: viewport.width - 5, y: 100 } });
      }
      // Hidden xterm is still "ready" before its ResizeObserver refits the PTY.
      const refitted = desktop && page.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/terminal/${id}` && response.request().method() === "POST" &&
        response.request().postDataJSON().type === "resize" && response.ok());
      await showPanel();
      await ready();
      await refitted;
      assert.equal(await xtermFontSize(), "17px");
      assert.ok(await ptyColumns("COLS_AFTER") < columnsBefore, "A larger font must refit the PTY to fewer columns");
      page.off("request", trackFontConnections);
      assert.deepEqual(fontConnections, [], "A font size change must not recreate the terminal or reconnect its stream");

      await page.screenshot({ path: join(artifacts, `${viewport.width}.png`), fullPage: true });
      const dimensions = await page.locator(".terminal-panel:visible").evaluate((element) => {
        const panel = element.getBoundingClientRect();
        const screen = element.querySelector(".xterm-screen").getBoundingClientRect();
        return { panelWidth: panel.width, screenWidth: screen.width, screenHeight: screen.height, fits: screen.right <= panel.right + 1 && screen.bottom <= panel.bottom + 1 };
      });
      assert.ok(dimensions.screenWidth > 100 && dimensions.screenHeight > 100 && dimensions.fits, JSON.stringify(dimensions));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

      if (desktop) {
        // Reopening the short dock should also leave a reader in scrollback.
        await run("printf 'HISTORY:%s\\n' {1..120}");
        await waitOutput("HISTORY:120");
        await page.keyboard.press("Shift+PageUp");
        await page.waitForFunction(() => !document.querySelector(".xterm-rows").textContent.includes("HISTORY:120"));
        const history = await text();
        await hidePanel();
        await openTerminal();
        await ready();
        await dock.locator(".xterm-screen").waitFor();
        assert.equal(await text(), history);
      }

      await page.getByRole("button", { name: "Restart terminal", exact: true }).click();
      await page.waitForFunction((oldId) => {
        const saved = JSON.parse(sessionStorage.getItem("pi-web:terminal-tabs"));
        return saved.tabs.length === 1 && saved.tabs[0].id !== oldId;
      }, id);
      await ready();
      assert.equal((await fetch(`${base}/api/terminal/${id}`)).status, 404);
      await run("exit 7");
      await page.getByText("Process exited with code 7", { exact: true }).waitFor();
      const currentId = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pi-web:terminal-tabs")).tabs[0].id);
      await page.getByRole("button", { name: "Terminate terminal workspace-a", exact: true }).click();
      await page.locator(".terminal-panel").waitFor({ state: "detached" });
      assert.equal((await fetch(`${base}/api/terminal/${currentId}`)).status, 404);

      let releaseCreation;
      const creationResponse = new Promise((resolve) => { releaseCreation = resolve; });
      await page.route("**/api/terminal", async (route) => {
        const response = await route.fetch();
        await creationResponse;
        await route.fulfill({ response });
      });
      await hidePanel();
      await openTerminal();
      await page.getByRole("button", { name: "Terminate terminal workspace-a", exact: true }).click();
      releaseCreation();
      await page.locator(".terminal-panel").waitFor({ state: "detached" });
      await page.unroute("**/api/terminal");
      for (const terminalId of created) assert.equal((await fetch(`${base}/api/terminal/${terminalId}`)).status, 404);

      await openTerminal();
      await ready();
      await run("export PR695_WORKSPACE=retained");

      // A second terminal in the same folder: its own shell, its own numbered tab, both kept by a reload.
      const createdBeforeSecond = created.size;
      await page.getByRole("button", { name: "New terminal in this folder", exact: true }).click();
      await page.getByRole("tab", { name: "Terminal: workspace-a (2)", exact: true }).waitFor();
      await ready();
      assert.equal(created.size, createdBeforeSecond + 1);
      // The shell compares its folder itself: a long temp path wraps in xterm's text, so it cannot be read back whole.
      await run(`printf '\\nSECOND:%s:%s:%s\\n' "\${PR695_WORKSPACE:-none}" "$$" "$([ "$PWD" = ${JSON.stringify(workspace)} ] && echo same-folder || echo other-folder)"`);
      await waitOutput("SECOND:none:[0-9]+:same-folder");
      const secondPid = (await text()).match(/SECOND:none:(\d+)/)[1];
      await page.reload();
      await ready();
      assert.equal(created.size, createdBeforeSecond + 1, "refresh must reconnect both, not create");
      await run("printf '\\nSECOND_AGAIN:%s\\n' \"$$\"");
      await waitOutput(`SECOND_AGAIN:${secondPid}`);
      await page.getByRole("tab", { name: "Terminal: workspace-a", exact: true }).click();
      await run("printf '\\nFIRST_AGAIN:%s\\n' \"$PR695_WORKSPACE\"");
      await waitOutput("FIRST_AGAIN:retained");
      // Opening the folder's terminal again reuses the existing shell.
      await hidePanel();
      await openTerminal();
      await ready();
      assert.equal(created.size, createdBeforeSecond + 1, "the terminal button must not start another shell");
      await page.getByRole("tab", { name: "Terminal: workspace-a (2)", exact: true }).click();
      await page.getByRole("button", { name: "Terminate terminal workspace-a (2)", exact: true }).click();
      await page.getByRole("tab", { name: "Terminal: workspace-a (2)", exact: true }).waitFor({ state: "detached" });
      await page.getByRole("tab", { name: "Terminal: workspace-a", exact: true }).click();
      await ready();
      await hidePanel();
      await showSidebar();
      if (desktop) {
        // The desktop terminal opens in the conversation's working directory.
        const project = page.locator(".session-tree-group-toggle").and(page.getByTitle(otherWorkspace, { exact: true }));
        if (await project.getAttribute("aria-expanded") !== "true") await project.click();
        await page.getByText("Other workspace session", { exact: true }).click();
        await page.getByText("Other workspace session message", { exact: true }).waitFor();
      } else {
        await showSidebarFiles(page);
        await filesPanel.getByRole("button").and(page.getByTitle(workspace, { exact: true })).first().click();
        await page.getByRole("menuitemradio").and(page.getByTitle(otherWorkspace, { exact: true })).click();
        await page.waitForFunction((root) => document.querySelector("#session-sidebar-panel-files .project-picker-button.is-project")?.title === root, otherWorkspace);
      }
      await openTerminal();
      await ready();
      const workspaceTabs = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pi-web:terminal-tabs")).tabs);
      assert.deepEqual(workspaceTabs.map((tab) => tab.cwd).sort(), [workspace, otherWorkspace].sort());
      const otherId = workspaceTabs.find((tab) => tab.cwd === otherWorkspace).id;
      assert.equal((await (await fetch(`${base}/api/terminal/${otherId}`)).json()).cwd, otherWorkspace);
      await page.getByRole("tab", { name: "Terminal: workspace-a", exact: true }).click();
      await run("printf '\\nWORKSPACE:%s\\n' \"$PR695_WORKSPACE\"");
      await waitOutput("WORKSPACE:retained");
      await page.screenshot({ path: join(artifacts, `${viewport.width}-workspaces.png`), fullPage: true });
      for (const name of ["workspace-a", "workspace-b"]) {
        await page.getByRole("button", { name: `Terminate terminal ${name}`, exact: true }).click();
      }
      await page.locator(".terminal-panel").waitFor({ state: "detached" });
      for (const terminalId of created) assert.equal((await fetch(`${base}/api/terminal/${terminalId}`)).status, 404);
      assert.deepEqual(errors, []);
      console.log(`PASS ${viewport.width}: real shell, files, sessions, refresh, reconnect, restart, exit, close during creation, a second terminal in one folder, workspace isolation`);
    } catch (error) {
      await page.screenshot({ path: join(artifacts, `failure-${viewport.width}.png`), fullPage: true });
      console.error(await page.locator("body").innerText());
      throw error;
    } finally {
      await context.close();
    }
  }
  if (!only || only.includes("touch-paste")) await touchPaste(browser, base);
}

// --- Paste on a phone: the Paste key and press-and-hold (lib/terminal-touch-paste.ts) ---

async function touchPaste(browser, base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: "en-US",
    hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const run = async (command) => {
    await page.locator(".terminal-panel:visible .xterm-helper-textarea").focus();
    await page.keyboard.type(command);
    await page.keyboard.press("Enter");
  };
  const waitOutput = (pattern) => page.waitForFunction((source) => {
    const panel = [...document.querySelectorAll(".terminal-panel")].find((element) => element.getBoundingClientRect().width > 0);
    return new RegExp(source).test(panel?.querySelector(".xterm-rows")?.textContent ?? "");
  }, pattern);
  const count = async (pattern) => ((await page.locator(".terminal-panel:visible .xterm-rows").innerText()).match(new RegExp(pattern, "g")) ?? []).length;
  const readLine = async (label) => {
    // READY_<label> is printed only by the command, not by its echo: `read` is about to wait.
    await run(`printf '%s_%s\\n' READY ${label}; read -r X; printf '\\n${label}:[%s]\\n' "$X"`);
    await waitOutput(`READY_${label}`);
    await page.waitForTimeout(200);
  };
  try {
    await page.goto(`${base}/?session=terminal-a1`);
    await page.getByText("Terminal session one message", { exact: true }).waitFor();
    const showSidebar = page.getByRole("button", { name: "Show sidebar", exact: true });
    if (await showSidebar.count() && await showSidebar.isVisible()) await showSidebar.click();
    await showSidebarFiles(page);
    await page.getByRole("button", { name: "Open workspace terminal", exact: true }).click();
    await page.locator(".terminal-panel:visible .is-ready").waitFor();
    const textarea = page.locator(".terminal-panel:visible .xterm-helper-textarea");

    // The Paste key reads the clipboard and types it into the terminal once.
    const pasteKey = page.getByRole("button", { name: "Paste", exact: true });
    await pasteKey.waitFor();
    await readLine("KEY");
    await page.evaluate(() => navigator.clipboard.writeText("key-pw-1"));
    await pasteKey.click();
    await page.waitForTimeout(300);
    await page.keyboard.press("Enter");
    await waitOutput("KEY:\\[key-pw-1\\]");
    assert.equal(await count("KEY:\\[key-pw-1\\]"), 1);
    assert.ok(await textarea.evaluate((el) => el === document.activeElement), "the Paste key keeps the focus in the terminal");

    // A touch puts xterm's hidden text box under the finger, editable and not transparent,
    // so that iOS's press-and-hold menu (Paste) is for it.
    const cdp = await context.newCDPSession(page);
    const screen = await page.locator(".terminal-panel:visible .xterm-screen").boundingBox();
    const point = { x: Math.round(screen.x + screen.width / 2), y: Math.round(screen.y + screen.height / 2) };
    await readLine("HOLD");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    const held = await textarea.evaluate((el, { x, y }) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        under: document.elementFromPoint(x, y) === el,
        centre: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        size: [rect.width, rect.height],
        opacity: style.opacity,
        userSelect: style.webkitUserSelect || style.userSelect,
        color: style.color,
      };
    }, point);
    assert.deepEqual(held, {
      under: true, centre: [point.x, point.y], size: [44, 44], opacity: "1", userSelect: "text", color: "rgba(0, 0, 0, 0)",
    });
    // What the menu's Paste does: a paste event on the text box with the clipboard's text.
    const left = await textarea.evaluate((el) => {
      const data = new DataTransfer();
      data.setData("text/plain", "hold-pw-2");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      return el.value;
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.equal(left, "", "the pasted text must not stay in the hidden text box");
    await page.keyboard.press("Enter");
    await waitOutput("HOLD:\\[hold-pw-2\\]");
    assert.equal(await count("HOLD:\\[hold-pw-2\\]"), 1, "pasted once");
    // After the paste, xterm has the text box back at the cursor.
    await page.waitForFunction(() => !document.querySelector(".terminal-panel .xterm.touch-paste-held"));
    const back = await textarea.evaluate((el) => el.getBoundingClientRect().width);
    assert.ok(back < 44, `text box back at the cursor (${back}px wide)`);

    // A drag keeps the target it started on (the output), not the text box moved under it.
    // (xterm 6.0 has no touch scrolling of its own; this keeps the way open for it.) Away from
    // the cursor: the browser's touch adjustment sends a touch beside it to the text box there.
    const drag = { x: Math.round(screen.x + screen.width - 40), y: Math.round(screen.y + screen.height - 120) };
    await page.evaluate(() => {
      window.__touchTargets = [];
      document.addEventListener("touchmove", (event) => window.__touchTargets.push(event.target.className), { capture: true });
    });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drag] });
    for (let step = 1; step <= 5; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: drag.x, y: drag.y - step * 20 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const targets = await page.evaluate(() => window.__touchTargets);
    assert.ok(targets.length > 0 && targets.every((name) => !String(name).includes("xterm-helper-textarea")), JSON.stringify(targets));
    await page.screenshot({ path: join(artifacts, "touch-paste.png") });
    await page.getByRole("button", { name: /^Terminate terminal/ }).click();
    await page.locator(".terminal-panel").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    console.log("PASS touch paste: Paste key, press-and-hold text box, drag target");
  } catch (error) {
    await page.screenshot({ path: join(artifacts, "failure-touch-paste.png") });
    throw error;
  } finally {
    await context.close();
  }
}
