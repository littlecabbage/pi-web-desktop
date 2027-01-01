import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import test from "node:test";
import { load } from "js-yaml";
import pkg from "../package.json" with { type: "json" };

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = (name) => load(read(`.github/workflows/${name}.yml`));
const desktop = workflow("desktop");
const repo = "littlecabbage/pi-web-desktop";
const tarball = "pi-web-desktop.tgz";
const installers = {
  macos: ["Pi-Web-Desktop-macos-arm64.dmg"],
  windows: ["Pi-Web-Desktop-windows-x64-Setup.exe", "Pi-Web-Desktop-windows-arm64-Setup.exe"],
};

const portable = installers.windows.map((name) => name.replace("-Setup.exe", "-Portable.zip"));
const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];

function artifacts(steps, action) {
  return steps.filter((step) => step.uses?.startsWith("actions/" + action + "-artifact@"));
}

test("both native workflows use the package and desktop sources from the same build", () => {
  assert.equal(pkg.repository.url, `git+https://github.com/${repo}.git`);
  const uploads = artifacts(desktop.jobs.package.steps, "upload");
  assert.equal(uploads.find((s) => s.with.name === "pi-web-desktop-npm").with.path, tarball);
  const sources = uploads.find((s) => s.with.name === "desktop-sources").with.path.trim().split("\n");
  for (const path of ["package.json", "package-lock.json", "packaging/", "apps/desktop/", "public/icons/"]) {
    assert.ok(sources.includes(path), path);
  }
  for (const os of Object.keys(installers)) {
    const job = desktop.jobs[os];
    assert.ok([job.needs].flat().includes("package"));
    assert.equal(job.uses, `./.github/workflows/${os}-app.yml`);
    assert.equal(job.with["use-package"], true);
    const app = workflow(os + "-app");
    assert.deepEqual(app.permissions, { contents: "read" });
    assert.deepEqual(app.on.pull_request.branches, ["dev-refactor"]);
    assert.ok(app.on.pull_request.paths.includes("apps/desktop/**"));
    assert.equal(app.on.workflow_call.inputs["use-package"].type, "boolean");
    const { steps, env } = app.jobs.build;
    assert.equal(env.PI_WEB_DESKTOP_TARBALL, tarball);
    const downloads = artifacts(steps, "download");
    assert.deepEqual(downloads.map((s) => s.with.name).sort(), ["desktop-sources", "pi-web-desktop-npm"]);
    assert.ok(downloads.every((s) => s.if === "inputs.use-package"));
    assert.ok(steps.every((s) => !s["continue-on-error"]));
  }
});

test("only Apple Silicon and the two Windows targets are offered on the download pages", () => {
  for (const [os, assets] of Object.entries(installers)) {
    const { steps } = workflow(os + "-app").jobs.build;
    const uploads = artifacts(steps, "upload");
    const files = uploads.flatMap((step) => step.with.path.trim().split("\n").map((file) => basename(file)));
    assert.deepEqual(files.sort(), (os === "windows" ? [...assets, ...portable] : [...assets]).sort());
    for (const upload of uploads) assert.equal(upload.with["if-no-files-found"], "error");
  }
  for (const path of guides) checkDownloads(path, [tarball, ...Object.values(installers).flat()]);
});

function checkDownloads(path, expected) {
  const content = read(path);
  const base = `https://github.com/${repo}/releases/latest/download/`;
  const links = content.match(/https:\/\/github\.com\/[^\s"<)]+\/releases\/(?:latest\/download|download\/[^/]+)\/[\w.-]+/g) ?? [];
  assert.deepEqual(new Set(links), new Set(expected.map((file) => base + file)), path);
  assert.doesNotMatch(content, /(?:agegr|littlecabbage)\/pi-web\/releases\/|releases\/[^\s")]*\.zip\b/i, path);
}

test("localized guides and release checklist agree on installers and optional portable packages", () => {
  for (const [os, assets] of Object.entries(installers)) {
    for (const path of [`docs/${os}-app.md`, `docs/${os}-app.zh-CN.md`]) {
      checkDownloads(path, assets);
      if (os === "windows") {
        const content = read(path);
        for (const file of portable) assert.ok(content.includes(file), `${path} missing ${file}`);
      }
    }
  }
  const checklist = read("docs/release.md");
  for (const file of [tarball, ...installers.macos, ...installers.windows, ...portable]) {
    const key = file === tarball ? "npm" : file.replace("Pi-Web-Desktop-", "").replace(/(?:\.dmg|-Setup\.exe|-Portable\.zip)$/, "");
    assert.ok(checklist.includes(`\`pi-web-desktop-${key}\` | \`${file}\``), file);
  }
});

test("every README documents the same CLI, compatibility and manual release inputs", () => {
  for (const path of guides) {
    const content = read(path);
    for (const text of [`@${repo}`, "pi-web-desktop status", "PI_WEB_DESKTOP_HOSTNAME", "PI_WEB_HOSTNAME",
      "PI_CODING_AGENT_DIR", "agegr/pi-web", "nightly", "workflow_dispatch", "`tag`", "`confirm_sha`", "CI"]) {
      assert.ok(content.includes(text), `${path}: ${text}`);
    }
  }
});

test("all guides keep loopback SSH access and link to the Tailscale Serve instructions", () => {
  const remote = read("docs/http2.md");
  assert.match(remote, /^### Tailscale Serve$/m);
  assert.ok(remote.includes("tailscale serve --bg 30141"));
  for (const path of guides) {
    const guide = read(path);
    const prefix = path === "README.md" ? "./docs/" : "./";
    assert.ok(guide.includes(`(${prefix}http2.md#tailscale-serve)`), path);
    assert.ok(guide.includes("-L 127.0.0.1:40141:127.0.0.1:30141"), path);
  }
});
