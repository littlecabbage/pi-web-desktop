import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { pageFramingHeaders } from "../../lib/frame-ancestors.ts";

const local = "http://127.0.0.1:30143";
const address = "http://localhost:30142";
let endpoint;
const tmp = process.env.RUNNER_TEMP;
const requests = [];
const remote = createServer((req, res) => {
  if (req.url === "/") {
    console.log("Document request", req.headers["sec-fetch-dest"]);
    requests.push(req.headers["sec-fetch-dest"]);
  }
  res.writeHead(200, { "Content-Type": "text/html", ...Object.fromEntries(pageFramingHeaders("")) });
  res.end('<body>Forwarded service<script>document.body.dataset.ready=String(self===top && !opener && !window.openPiTunnel)</script></body>');
});
remote.listen(30142, "127.0.0.1");
await once(remote, "listening");

async function until(label, f, seconds = 30) {
  for (let i = 0; i < seconds * 4; i++) {
    const value = await f();
    if (value) return value;
    await delay(250);
  }
  throw new Error("Timeout: " + label);
}

const log = join(process.env.LOCALAPPDATA, "io.github.littlecabbage.pi-web-desktop", "logs", "server.log");
const app = spawn(join(tmp, "portable", "Pi Web Desktop.exe"), [], { cwd: tmp, stdio: "ignore", env: {
  ...process.env, PI_CODING_AGENT_DIR: join(tmp, "test-agent"),
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222",
} });
let browser;
try {
  await until("WebView startup", async () => {
    assert.equal(app.exitCode, null);
    for (const host of ["127.0.0.1", "[::1]"]) {
      endpoint = "http://" + host + ":9222";
      try {
        const resp = await fetch(endpoint + "/json/version", {signal: AbortSignal.timeout(600)});
        if (resp.ok) return true;
      } catch { /* startup */ }
    }
    if (existsSync(log) && /failed|channel is empty/i.test(readFileSync(log, "utf8"))) throw Error("launcher failed");
    return false;
  }, 45);
  browser = await chromium.connectOverCDP(endpoint);
  const pages = () => browser.contexts().flatMap((context) => context.pages());
  const main = await until("main window", () => pages().find(p => p.url().startsWith(local + "/")));
  await main.waitForFunction(() => typeof window.openPiTunnel === "function");
  console.log("Local primary window loaded", main.url());
  main.on("pageerror", e => console.log("Webview error", e.message));
  let blocked = false;
  main.on("console", m => { if (/frame-ancestors/.test(m.text())) { blocked = true; console.log(m.text()); } });
  await main.evaluate(address => {
    const key = "pi-web-desktop:machines:v1";
    const value = JSON.stringify([{ name: "Forwarded", mode: "embed", address, icon: "server" }]);
    localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent("storage", {key, newValue: value}));
  }, address);
  await main.reload({ waitUntil: "domcontentloaded" });
  const machine = main.locator('button[aria-label^="Forwarded"]').first();
  await machine.waitFor({ state: "visible" });
  console.log("Found saved machine", await machine.getAttribute("aria-label"));
  // WebView2 must still refuse a cross-origin iframe with the default headers.
  await main.evaluate(address => {
    const control = document.createElement("iframe");
    control.id = "frame-control";
    control.src = address;
    document.body.append(control);
  }, address);
  await until("blocked control frame", () => blocked || main.frames().some(f => /^(chrome|edge)-error:/.test(f.url())));
  await main.locator("#frame-control").evaluate(el => el.remove());
  console.log("Restricted iframe blocked as expected");
  await machine.click({ timeout: 10000 });
  const windows = () => pages().filter(p => p.url() === address + "/");
  const target = await until("top-level tunnel window", () => windows()[0]);
  await target.locator('body[data-ready="true"]').waitFor();
  assert.equal(await target.locator("body").innerText(), "Forwarded service");
  await target.evaluate(() => { window.retained = 1; });
  await main.bringToFront();
  await machine.click({ timeout: 10000 });
  await delay(2000);
  assert.equal(windows().length, 1);
  assert.equal(await target.evaluate(() => window.retained), 1);
  assert.equal(new URL(main.url()).origin, local);
  assert.equal(requests.filter(r=>r==="document").length, 1);
  const pid = execFileSync("pwsh", ["-NoProfile", "-Command", "(Get-Process -Name 'Pi Web Desktop').Id"], {encoding:"utf8"}).trim();
  assert.equal(pid, String(app.pid));
  console.log("PASS: main and forwarded windows share one application process. Repeated click kept document state.");
} finally {
  if (existsSync(log)) console.log("App server log", readFileSync(log, "utf8").slice(-1450));
  console.log(execFileSync("pwsh", ["-NoProfile", "-Command", `
    Get-Process -Name 'Pi Web Desktop' -ErrorAction SilentlyContinue | Format-List Id, MainWindowTitle
    Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' AND ParentProcessId=${app.pid}" | ForEach-Object {
      [pscustomobject]@{ PID=$_.ProcessId; DebugPort= [regex]::Match($_.CommandLine, '--remote-debugging-port=([0-9]+)').Value }
    }
    netstat -ano | Select-String ':9222\\s|:3014[23]\\s' | Select-Object -First 10
    exit 0
  `], {encoding:"utf8"}));
  if (browser) {
    console.log("Final URLs", browser.contexts().flatMap(c => c.pages().map(p => p.url())));
    await browser.close();
  }
  app.kill();
  remote.closeAllConnections();
  remote.close();
}
