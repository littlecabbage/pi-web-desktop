// Compare an installed CLI with the independently deployed Node service.
// Both use a disposable HOME. No browser, model, real projects or credentials.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { request } from "node:http";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { createHistory, git } from "../../core/test/git-repository.mjs";
import { encodeFilePathForApi } from "../../lib/file-paths.ts";
import { testEnvironment, withProductionCli } from "../production-cli.mjs";
import { withService } from "./standalone-server.mjs";

const [, , cli, service, mode] = process.argv;
assert.ok(cli && service, "Expected installed CLI directory and standalone service directory");
const smoke = mode === "--smoke";
const rounds = smoke ? 2 : 30;
const MiB = 1024 * 1024;
const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "pi-web-files-")));
const results = resolve("test-results/p4-3");
fs.mkdirSync(results, { recursive: true });
const out = fs.mkdtempSync(join(results, "run-"));
const log = fs.createWriteStream(join(out, "server.log"));
const report = {
  started: new Date().toISOString(), cli, service, node: process.version, rounds, smoke,
  baselineBuild: fs.readFileSync(join(cli, ".next/BUILD_ID"), "utf8").trim(),
  candidateVersion: JSON.parse(fs.readFileSync(join(service, "package.json"), "utf8")).version,
  os: platform() + " " + release(), arch: process.arch, cpus: cpus().length, load: loadavg(),
  command: process.argv, samplesFailed: 0,
};
console.log(out);

function seed(name) {
  const home = join(root, name);
  const cwd = join(home, "project");
  const outside = join(home, "outside");
  const other = join(home, "other");
  const note = join(cwd, "note.txt");
  const stream = join(cwd, "bytes.bin");
  for (const dir of ["agent", "project/site", "project/src", "outside", "other"]) {
    fs.mkdirSync(join(home, dir), { recursive: true });
  }
  createHistory(cwd);
  fs.writeFileSync(note, "tracked");
  fs.writeFileSync(join(cwd, ".gitignore"), "ignored\n");
  fs.writeFileSync(join(cwd, "site/index.html"), '<link rel="stylesheet" href="style.css">');
  fs.writeFileSync(join(cwd, "site/style.css"), "body{color:green}");
  git(cwd, "add", ".");
  git(cwd, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Tracked");
  fs.writeFileSync(note, "edited");
  fs.writeFileSync(stream, "0123456789");
  fs.truncateSync(stream, 8 * MiB);
  fs.writeFileSync(join(cwd, "ignored"), "hidden");
  for (let i = 0; i < 500; i++) fs.writeFileSync(join(cwd, "src", i + ".md"), "text");
  // Separate uncached index requests from repeated opens of the same project.
  for (let i = 0; i <= rounds; i++) {
    const dir = join(cwd, "cold", String(i));
    fs.mkdirSync(dir, { recursive: true });
    for (let j = 0; j < 32; j++) fs.writeFileSync(join(dir, j + ".txt"), "cold");
  }
  fs.writeFileSync(join(outside, "only.txt"), "approved");
  fs.writeFileSync(join(other, "only.txt"), "private");
  fs.symlinkSync(outside, join(cwd, "linked"), "dir");
  return { name, home, cwd, outside, other, note, stream };
}

const file = (path, type) => "/api/files/" + encodeFilePathForApi(path) + "?type=" + type;
const query = (path, args) => "/api/" + path + "?" + new URLSearchParams(args);
const post = (body, method = "POST") => ({
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

async function checked(url, options, status = 200) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: "error", ...options });
  if (response.status !== status) {
    assert.fail(url + " expected " + status + " got " + response.status + " " + (await response.text()).slice(0, 300));
  }
  return response;
}

async function contract(arm) {
  const { base, home, cwd, outside, other, note, stream } = arm;
  const api = async (path, options, status) => (await checked(base + path, options, status)).json();
  assert.deepEqual(await api("/api/home"), { home });
  assert.equal((await api(query("cwd/browse", { path: cwd }))).path, cwd);
  await api(file(note, "read"), {}, 403);
  await api("/api/cwd/validate", post({ cwd: "relative" }), 400);
  const selected = await api("/api/cwd/validate", post({ cwd }));
  assert.equal(selected.projectRoot, cwd);
  const entries = await api(query("file-index/browse", { cwd, path: "../outside" }));
  assert.ok(entries.entries.length > 0);
  await api(file(join(outside, "only.txt"), "read"), {}, 403);
  const list = await api(file(cwd, "list"));
  assert.equal(list.entries.find(e => e.name === "linked").outsideLinkTarget, outside);
  const link = join(cwd, "linked");
  await api(file(link, "list"), {}, 403);
  await api(file(link, "allow-link"), post({ target: outside }));
  assert.equal((await api(file(join(link, "only.txt"), "read"))).content, "approved");
  fs.unlinkSync(link);
  fs.symlinkSync(other, link, "dir");
  await api(file(join(link, "only.txt"), "read"), {}, 403);
  await api(file(join(other, "only.txt"), "read"), {}, 403);

  const diff = await api(query("git/diff", { cwd, path: note }));
  assert.match(diff.patch, /\+edited/);
  const status = await api(query("git/status", { cwd }));
  assert.ok(JSON.stringify(status).includes("note.txt"));
  const conflict = await api(file(note, "read"));
  fs.writeFileSync(note, "external edit");
  await api(file(note, "write"), post({ base: conflict.edit.sha256, text: "draft" }), 409);
  assert.equal(fs.readFileSync(note, "utf8"), "external edit");

  const path = "/api/worktrees";
  const listing = await api(query("worktrees", { cwd }));
  assert.equal(listing.projectKey, selected.projectKey);
  const branch = { cwd, branch: "probe" };
  await api(path, post({ ...branch, cwd: join(cwd, "site") }), 403);
  const tree = await api(path, post(branch));
  assert.equal((await api(path, post(branch), 409)).code, "branch_in_use");
  assert.equal((await api(file(join(tree.path, "note.txt"), "read"))).content, "tracked");
  await api(path, post({ cwd, path: tree.path }, "DELETE"));
  assert.equal((await api(query("worktrees", { cwd: tree.path }), {}, 400)).reason, "cwd-missing");

  const { url } = await api(file(join(cwd, "site/index.html"), "html-preview"));
  const frame = { headers: { origin: "null", "sec-fetch-site": "cross-site" } };
  const html = await checked(base + url, frame);
  assert.match(html.headers.get("content-security-policy"), /^sandbox /);
  assert.equal(html.headers.get("referrer-policy"), "no-referrer");
  assert.match(await html.text(), /style\.css/);
  const css = await checked(new URL("style.css", base + url), frame);
  assert.equal(css.headers.get("access-control-allow-origin"), "*");
  assert.match(await css.text(), /color:green/);
  for (const invalid of ["/api/html-preview/invalid/site/index.html", url.replace("site/index.html", "linked/only.txt")]) {
    const denied = await checked(base + invalid, frame, 404);
    assert.match(denied.headers.get("content-security-policy"), /^sandbox /);
    await denied.text();
  }
  await api(file(note, "read"), frame, 403);
  const partial = await checked(base + file(stream, "download"), { headers: { range: "bytes=1-4" } }, 206);
  assert.equal(partial.headers.get("content-range"), "bytes 1-4/" + 8 * MiB);
  assert.equal(await partial.text(), "1234");
  const folder = await api("/api/default-cwd", post({}));
  assert.ok(folder.cwd.startsWith(join(home, "pi-cwd")));
  const starter = await api("/api/starter-project", post({}));
  const example = join(starter.cwd, "AGENTS.md");
  assert.ok(fs.existsSync(example));
  fs.writeFileSync(example, "user sample");
  await api("/api/starter-project", post({}));
  assert.equal(fs.readFileSync(example, "utf8"), "user sample");
  await api("/api/open-in-explorer", post({ cwd: other }), 403);
  if (arm.name === "candidate") {
    const forwarded = post({});
    forwarded.headers["x-forwarded-for"] = "192.0.2.1, 127.0.0.1";
    assert.equal((await api("/api/open-in-explorer", forwarded, 403)).error, "remote");
  }
  const headers = response => Object.fromEntries(["content-type", "cache-control", "content-security-policy",
    "access-control-allow-origin", "referrer-policy", "x-content-type-options", "content-range",
  ].map(header => [header, response.headers.get(header)]));
  const normalize = body => JSON.parse(JSON.stringify(body).replaceAll(home, "<home>"));
  return { diff: normalize(diff), status: normalize(status), html: headers(html), css: headers(css),
    download: headers(partial), conflict: 409, branchTaken: 409, removed: "cwd-missing" };
}

async function watch(arm) {
  const { note, base } = arm;
  const events = await checked(base + file(note, "watch"), { signal: AbortSignal.timeout(90000) });
  assert.match(events.headers.get("content-type"), /^text\/event-stream/);
  const reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  async function receive(name) {
    while (true) {
      while (!buffer.includes("\n\n")) {
        const { value, done } = await reader.read();
        assert.equal(done, false);
        buffer += value;
      }
      const cut = buffer.indexOf("\n\n");
      const message = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      if (message.startsWith("event: " + name + "\n")) {
        return JSON.parse(message.split("\ndata: ")[1]);
      }
    }
  }
  assert.equal((await receive("connected")).filePath, note);
  async function read() {
    return (await checked(base + file(note, "read"))).json();
  }
  let version = (await read()).edit.sha256;
  return {
    async save(i) {
      const text = ("edit " + String(i).padStart(3, "0")).padEnd(4096, "x");
      const payload = post({ text, base: version });
      const at = performance.now();
      const [saved, change] = await Promise.all([
        checked(base + file(note, "write"), payload).then(response => response.json()),
        receive("change"),
      ]);
      const elapsed = performance.now() - at;
      assert.equal(change.size, 4096);
      const current = await read();
      assert.equal(current.content, text);
      assert.equal(current.edit.sha256, saved.sha256);
      assert.notEqual(saved.sha256, version);
      version = saved.sha256;
      return elapsed;
    },
    cancel: () => reader.cancel(),
  };
}

async function coldIndex({ cwd, base }, i) {
  const url = base + query("file-index", { cwd: join(cwd, "cold", String(i)) });
  const at = performance.now();
  const { files } = await (await checked(url)).json();
  const elapsed = performance.now() - at;
  assert.equal(files.length, 32);
  return elapsed;
}

async function index({ cwd, base }) {
  const url = base + query("file-index", { cwd });
  const at = performance.now();
  const { files, truncated } = await (await checked(url)).json();
  const elapsed = performance.now() - at;
  assert.equal(truncated, false);
  assert.equal(files.filter(name => name.startsWith("src/")).length, 500);
  assert.ok(!files.includes("ignored"));
  return elapsed;
}

async function firstByte({ stream, base }) {
  const url = base + file(stream, "download");
  const at = performance.now();
  const reader = (await checked(url)).body.getReader();
  const { value } = await reader.read();
  const elapsed = performance.now() - at;
  assert.equal(value[0], 48);
  await reader.cancel();
  return elapsed;
}

function distribution(ms) {
  const sorted = ms.slice().sort((a, b) => a - b);
  const quantile = n => sorted[Math.ceil(ms.length * n) - 1];
  return { p50: quantile(.5), p95: quantile(.95), samples: ms };
}

async function compare(arms, run) {
  const samples = { baseline: [], candidate: [] };
  for (let i = 0; i <= rounds; i++) {
    for (const arm of i % 2 ? arms : arms.slice().reverse()) {
      const value = await run(arm, i).catch(error => {
        report.samplesFailed++;
        throw error;
      });
      if (i > 0) samples[arm.name].push(value);
    }
  }
  const baseline = distribution(samples.baseline);
  const candidate = distribution(samples.candidate);
  const limit = baseline.p95 + Math.max(20, baseline.p95 * .1);
  return { baseline, candidate, limit, passed: candidate.p95 <= limit };
}

const exec = promisify(execFile);
async function rss(pid) {
  const { stdout } = await exec("ps", ["-axo", "pid=,ppid=,rss="], { maxBuffer: 8 * MiB });
  const table = stdout.trim().split("\n").map(line => line.trim().split(/\s+/).map(Number));
  const subtree = new Set([pid]);
  for (const child of subtree) {
    for (const [id, parent] of table) if (parent === child) subtree.add(id);
  }
  const kib = table.reduce((sum, [id, , value]) => sum + (subtree.has(id) ? value : 0), 0);
  assert.ok(kib > 0);
  return kib / 1024;
}

const part = (fileName) => Buffer.from('--fixture\r\nContent-Disposition: form-data; name="files"; filename="' + fileName +
  '"\r\nContent-Type: application/octet-stream\r\n\r\n');
const headers = { "content-type": "multipart/form-data; boundary=fixture" };
const end = Buffer.from("\r\n--fixture--\r\n");
const chunk = Buffer.alloc(64 * 1024, 1);
async function* multipart(fileName, bytes) {
  yield part(fileName);
  for (let left = bytes; left > 0; left -= chunk.length) yield chunk.subarray(0, left);
  yield end;
}

async function upload(arm, bytes, status) {
  const name = "upload-" + bytes + ".bin";
  const wire = part(name).length + bytes + end.length;
  const response = await checked(arm.base + file(arm.cwd, "upload"), {
    method: "POST", headers: { ...headers, "content-length": String(wire) },
    body: multipart(name, bytes), duplex: "half",
  }, status);
  await response.json();
  const path = join(arm.cwd, name);
  if (status === 200) assert.equal(fs.statSync(path).size, bytes);
  else assert.equal(fs.existsSync(path), false);
}

async function uploadPeak(arm) {
  const samples = [await rss(arm.pid)];
  let running = true;
  const sampler = (async () => {
    while (running) {
      samples.push(await rss(arm.pid));
      await delay(10);
    }
  })();
  try {
    await upload(arm, 100 * MiB, 200);
  } finally {
    running = false;
    await sampler;
  }
  samples.push(await rss(arm.pid));
  return { peakMiB: Math.max(...samples), samples };
}

async function checkInterruptedUpload({ base, cwd }) {
  const url = base + file(cwd, "upload");
  const name = "interrupted.bin";
  const req = request(url, { method: "POST", headers });
  req.on("error", () => {});
  req.write(part(name));
  req.write(chunk);
  await delay(50);
  req.destroy();
  await delay(50);
  await (await checked(base + "/api/home")).json();
  assert.ok(!fs.existsSync(join(cwd, name)));
}

async function checkDeclaredLimit({ base, cwd }) {
  const url = base + file(cwd, "upload");
  const req = request(url, {
    method: "POST", headers: { ...headers, "content-length": String(116 * MiB + 1) },
    signal: AbortSignal.timeout(3000),
  });
  try {
    req.flushHeaders();
    const [result] = await once(req, "response");
    assert.equal(result.statusCode, 413);
    result.resume();
  } finally {
    req.destroy();
  }
}

async function run(baseline, candidate) {
  const arms = [baseline, candidate];
  const expected = await contract(baseline);
  assert.deepEqual(await contract(candidate), expected);
  const { status, ...rest } = expected;
  report.contract = { ...rest, gitFiles: status.files.length };
  await checkInterruptedUpload(candidate);
  await checkDeclaredLimit(candidate);
  for (const arm of arms) arm.watch = await watch(arm);
  try {
    report.saveAndChange = await compare(arms, (arm, i) => arm.watch.save(i));
    report.coldIndex = await compare(arms, coldIndex);
    report.warmIndex = await compare(arms, index);
    report.firstByte = await compare(arms, firstByte);
    await firstByte(candidate);
  } finally {
    await Promise.all(arms.map(arm => arm.watch.cancel()));
  }
  const started = performance.now();
  // Renaming an open file is legal on POSIX. Check the actual handles too.
  await assert.rejects(exec("lsof", ["-n", "-Fp", candidate.stream]), error =>
    error.code === 1 && error.stdout === "" && error.stderr === "");
  report.cancelledDownloadHandleCheckMs = performance.now() - started;
  for (const arm of arms) {
    fs.renameSync(arm.stream, arm.stream + ".released");
    fs.unlinkSync(arm.stream + ".released");
  }
  if (!smoke) {
    const before = await uploadPeak(baseline);
    const after = await uploadPeak(candidate);
    const limit = before.peakMiB + Math.max(32, before.peakMiB * .15);
    report.upload = { baseline: before, candidate: after, limit, passed: after.peakMiB <= limit };
    await upload(candidate, 100 * MiB + 1, 413);
    for (const [key, data] of Object.entries(report)) {
      if (data?.passed === false) assert.fail(key + " exceeds agreed threshold");
    }
  }
}

try {
  const baseline = seed("baseline");
  const candidate = seed("candidate");
  await withProductionCli(resolve(cli), baseline.home, (base, pid) => withService(
    resolve(service, "server.mjs"), resolve(service), { ...testEnvironment(candidate.home), NODE_ENV: "production" },
    (url, child) => run({ ...baseline, base, pid }, { ...candidate, base: url, pid: child }), log,
  ), log);
  report.passed = true;
  console.log(JSON.stringify(report, (key, value) => key === "samples" ? undefined : value, 2));
} finally {
  report.finished = new Date().toISOString();
  fs.writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  log.end();
  fs.rmSync(root, { recursive: true, force: true });
}
