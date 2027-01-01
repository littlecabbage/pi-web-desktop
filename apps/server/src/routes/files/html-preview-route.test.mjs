import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const original = { agentDir: process.env.PI_CODING_AGENT_DIR };
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pi-web-html-preview-route-")));
process.env.PI_CODING_AGENT_DIR = path.join(base, "agent");
test.after(() => {
  if (original.agentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = original.agentDir;
  fs.rmSync(base, { recursive: true, force: true });
});

const jiti = createJiti(import.meta.url, { alias: { "@": process.cwd() }, moduleCache: false });
const files = await jiti.import("./content.ts");
const preview = await jiti.import("./html-preview.ts");
const { allowFileRoot } = await jiti.import("../../../../../core/src/security/workspace-roots.ts");
const { HTML_PREVIEW_SANDBOX } = await jiti.import("../../../../../packages/contracts/src/html-preview-sandbox.ts");

const project = path.join(base, "project");
fs.mkdirSync(path.join(project, "site"), { recursive: true });
fs.writeFileSync(path.join(project, "site/index.html"), "<!doctype html><html><head><link rel=stylesheet href=style.css></head></html>");
fs.writeFileSync(path.join(project, "site/style.css"), "body{color:red}");
fs.writeFileSync(path.join(project, "site/pic.svg"), "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
fs.writeFileSync(path.join(project, ".env"), "SECRET=1");
fs.writeFileSync(path.join(base, "loose.html"), "<p>outside</p>");
allowFileRoot(project);

function segments(file) {
  return file.replace(/\\/g, "/").split("/").filter(Boolean);
}

async function grantUrl(file) {
  const response = await files.GET(new Request("http://localhost/api/files/x?type=html-preview"), {
    params: Promise.resolve({ path: segments(file) }),
  });
  return { status: response.status, body: await response.json() };
}

function serve(url, init) {
  const [, , , token, ...rest] = new URL(url, "http://localhost").pathname.split("/");
  return preview.GET(new Request(new URL(url, "http://localhost"), init), {
    params: Promise.resolve({ token, path: rest.map(decodeURIComponent) }),
  });
}

test("an HTML file in an allowed folder gets a page URL under its deepest root", async () => {
  const { status, body } = await grantUrl(path.join(project, "site/index.html"));
  assert.equal(status, 200);
  assert.match(body.url, /^\/api\/html-preview\/[A-Za-z0-9_-]+\/site\/index\.html$/);
  assert.equal((await grantUrl(path.join(project, "site/style.css"))).status, 400);
  assert.equal((await grantUrl(path.join(base, "loose.html"))).status, 403);
});

test("the page and its files come back sandboxed, the page with the storage shim", async () => {
  const { body } = await grantUrl(path.join(project, "site/index.html"));
  const page = await serve(body.url);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(page.headers.get("content-security-policy"), `sandbox ${HTML_PREVIEW_SANDBOX}`);
  assert.equal(page.headers.get("access-control-allow-origin"), "*");
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.match(await page.text(), /^<!doctype html><html data-pi-l="1"><head data-pi-l="1"><script data-pi-web-polyfill="storage">[\s\S]*<script data-pi-web-polyfill="pick">[\s\S]*<link data-pi-l="1" rel=stylesheet href=style.css>/);
  assert.equal(fs.readFileSync(path.join(project, "site/index.html"), "utf8").includes("polyfill"), false);

  const css = await serve(body.url.replace("index.html", "style.css"));
  assert.equal(css.headers.get("content-type"), "text/css");
  assert.equal(await css.text(), "body{color:red}");

  // An SVG takes the preview's sandbox, not the file route's script-free policy.
  const svg = await serve(body.url.replace("index.html", "pic.svg"));
  assert.equal(svg.headers.get("content-type"), "image/svg+xml");
  assert.equal(svg.headers.get("content-security-policy"), `sandbox ${HTML_PREVIEW_SANDBOX}`);

  const ranged = await serve(body.url.replace("index.html", "style.css"), { headers: { range: "bytes=0-3" } });
  assert.equal(ranged.status, 206);
  assert.equal(await ranged.text(), "body");
});

test("unknown tokens, dot files and missing files are not found", async () => {
  const { body } = await grantUrl(path.join(project, "site/index.html"));
  for (const url of [
    body.url.replace(/html-preview\/[^/]+/, "html-preview/nope"),
    body.url.replace("site/index.html", ".env"),
    body.url.replace("index.html", "missing.css"),
    body.url.replace("site/index.html", "site"),
  ]) {
    const response = await serve(url);
    assert.equal(response.status, 404, url);
    assert.equal(response.headers.get("content-security-policy"), `sandbox ${HTML_PREVIEW_SANDBOX}`);
  }
});

test("the proxy lets the sandboxed page's own requests through, Host check included", async () => {
  const { createApp } = await jiti.import("../../create-app.ts");
  const { route } = await jiti.import("../../http/routes.ts");
  const proxy = createApp([route("/api/html-preview/[token]/[...path]", { GET: () => new Response() })]);
  const frameRequest = (url, init = {}) => new Request(url, {
    ...init,
    headers: { host: new URL(url).host, "sec-fetch-site": "cross-site", origin: "null", ...init.headers },
  });
  // Cross-site, as the frame's module scripts and fetches arrive.
  assert.equal((await proxy(frameRequest("http://localhost/api/html-preview/t/app.js"))).status, 200);
  assert.equal((await proxy(frameRequest("http://evil.example/api/html-preview/t/app.js"))).status, 403);
  // Only reads: anything else, and any other route, goes through the usual checks.
  assert.equal((await proxy(frameRequest("http://localhost/api/html-preview/t/x", { method: "POST" }))).status, 403);
  assert.equal((await proxy(frameRequest("http://localhost/api/files/x?type=read"))).status, 403);
  assert.equal((await proxy(frameRequest("http://localhost/api/html-previewx/t"))).status, 403);
});
