import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pageFramingHeaders } from "../../lib/frame-ancestors.ts";

// Only a disposable extraction on this clean runner. No modified files are uploaded.
assert.equal(process.env.GITHUB_ACTIONS, "true");
const tmp = process.env.RUNNER_TEMP;
const copy = join(tmp, "portable");
const chunks = join(copy, "payload/app/node_modules/@littlecabbage/pi-web-desktop/.next/static/chunks");
function sidebarFixture() {
  if (window !== window.top || location.origin !== "http://127.0.0.1:30143" || window.forwardingTest) return;
  window.forwardingTest = true;
  const address = "http://localhost:30142";
  const notify = (name) => { new Image().src = address + "/" + name; };
  notify("local-frame");
  const key = "pi-web-desktop:machines:v1";
  const value = JSON.stringify([{ name: "Forwarded", mode: "embed", address, icon: "server" }]);
  localStorage.setItem(key, value);
  const timer = setInterval(() => {
    window.dispatchEvent(new StorageEvent("storage", {key, newValue: value}));
    const item = document.querySelector('button[aria-label^="Forwarded"]');
    if (!item) return;
    clearInterval(timer);
    notify(typeof window.openPiTunnel === "function" ? "native-ready" : "missing-bridge");
    const frame = document.createElement("iframe");
    frame.src = address + "/control";
    frame.hidden = true;
    document.body.append(frame);
    setTimeout(() => {
      notify("first-click");
      item.click();
    }, 1500);
    setTimeout(() => {
      notify("repeat-click");
      document.querySelector('button[aria-label^="Forwarded"]').click();
      setTimeout(() => notify("done"), 3000);
    }, 6000);
  }, 300);
}
const fixtures = readdirSync(chunks, {recursive:true}).filter(name => name.endsWith(".js") &&
  (/^turbopack-/.test(name) || readFileSync(join(chunks, name), "utf8").includes("machines:v1")));
console.log("Test entries", fixtures);
assert.ok(fixtures.length);
for (const name of fixtures) appendFileSync(join(chunks, name), "\n;(" + sidebarFixture.toString() + ")();\n");

const events = [];
const remote = createServer((req, res) => {
  const kind = req.headers["sec-fetch-dest"];
  console.log(req.url, kind, req.headers["user-agent"]?.includes("Edg/"));
  events.push([req.url,kind]);
  res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store", ...Object.fromEntries(pageFramingHeaders("")) });
  res.end('<body>Forwarded service<script>new Image().src = self!==top ? "/unsafe-frame" : opener || window.openPiTunnel ? "/unsafe-bridge" : "/remote-ready"</script></body>');
});
remote.listen(30142, "127.0.0.1");
await once(remote, "listening");
const got = name => events.some(([url]) => url === name);
const log = join(process.env.LOCALAPPDATA, "io.github.littlecabbage.pi-web-desktop", "logs", "server.log");
const app = spawn(join(copy, "Pi Web Desktop.exe"), [], {
  cwd: tmp, stdio: "ignore", env: { ...process.env, PI_CODING_AGENT_DIR: join(tmp, "test-agent") }
});
try {
  for (let i=0; i<140 && !got("/done"); ++i) {
    assert.equal(app.exitCode, null);
    await delay(500);
  }
  assert.ok(got("/native-ready") && got("/done"), "main page must run both sidebar clicks");
  assert.ok(events.some(([url, kind]) => url === "/control" && kind === "iframe"));
  assert.ok(!got("/unsafe-frame") && !got("/unsafe-bridge"));
  assert.ok(got("/remote-ready"), "independent document did not start");
  assert.deepEqual(events.filter(([url])=>url==="/"), [["/", "document"]]);
  const pid = execFileSync("pwsh", ["-NoProfile", "-Command", "(Get-Process -Name 'Pi Web Desktop').Id"], {encoding:"utf8"}).trim();
  assert.equal(pid, String(app.pid));
  console.log("PASS: blocked embedded control, two sidebar clicks, one independent remote document, one desktop process");
} finally {
  if (existsSync(log)) console.log("App server log", readFileSync(log, "utf8").slice(-1500));
  app.kill();
  remote.closeAllConnections();
  remote.close();
}
