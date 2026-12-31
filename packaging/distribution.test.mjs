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

function artifacts(steps, action) {
  return steps.filter((step) => step.uses?.startsWith("actions/" + action + "-artifact@"));
}

test("both native workflows use the package and desktop sources from the same build", () => {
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
  const base = `https://github.com/${repo}/releases/latest/download/`;
  const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];
  for (const [os, assets] of Object.entries(installers)) {
    const { steps } = workflow(os + "-app").jobs.build;
    const uploads = artifacts(steps, "upload");
    const files = uploads.flatMap((step) => step.with.path.trim().split("\n").map((file) => basename(file)));
    assert.deepEqual(files.sort(), (os === "windows" ? [...assets, ...portable] : [...assets]).sort());
    for (const upload of uploads) assert.equal(upload.with["if-no-files-found"], "error");
    for (const path of [...guides, `docs/${os}-app.md`, `docs/${os}-app.zh-CN.md`, "site/index.html"]) {
      const content = read(path);
      for (const asset of assets) assert.ok(content.includes(base + asset), `${path} missing ${asset}`);
      assert.doesNotMatch(content, /(?:agegr|littlecabbage)\/pi-web\/releases\//i, path);
      const links = content.match(/releases\/[^\s")]*\.zip\b/gi) ?? [];
      const expected = path === "site/index.html" ? portable.map((file) => "releases/latest/download/" + file) : [];
      assert.deepEqual(links.sort(), expected.sort(), path);
    }
  }
  for (const path of [...guides, "site/index.html"]) {
    assert.ok(read(path).includes(base + tarball), path);
  }
});

test("Compose exposes the container through host loopback without a web password", () => {
  const compose = read("compose.yaml");
  const service = load(compose).services["pi-web-desktop"];
  assert.equal(service.environment.PI_WEB_DESKTOP_HOSTNAME, "0.0.0.0");
  assert.deepEqual(service.ports, ["127.0.0.1:${PI_WEB_DESKTOP_PORT:-${PI_WEB_PORT:-30141}}:30141"]);
  assert.doesNotMatch(compose + read(".env.example"), /PI_WEB(?:_DESKTOP)?_PASSWORD/);
  assert.equal(pkg.repository.url, `git+https://github.com/${repo}.git`);
});

test("Linux images assemble the CLI production runtime without desktop sources", () => {
  const docker = read("Dockerfile");
  const ignore = read(".dockerignore").trim().split(/\r?\n/);
  assert.ok(ignore.includes("apps/desktop"));
  for (const workspace of pkg.workspaces) {
    assert.ok(docker.includes("COPY " + workspace + "/package.json ./" + workspace + "/"), workspace);
  }
  assert.ok(docker.includes("npm run build && npm run package:cli -- /runtime"));
  assert.ok(docker.includes("npm ci --omit=dev --ignore-scripts"));
  assert.ok(docker.includes("COPY --from=build --chown=node:node /runtime/ ./"));
  assert.ok(docker.includes('CMD ["node", "bin/pi-web.js"]'));
  assert.doesNotMatch(docker, /apps\/desktop|\.next|next\.config/);
  const { jobs } = workflow("publish");
  const build = Object.values(jobs).flatMap(job => job.steps).find(step => step.uses?.startsWith("docker/build-push-action@"));
  assert.deepEqual(build.with.platforms.split(","), ["linux/amd64", "linux/arm64"]);
});

test("container verification refuses unsafe published addresses and extra ports", async () => {
  const { loopbackOrigin } = await import("./linux/smoke.mjs");
  const binding = { HostIp: "127.0.0.1", HostPort: "54199" };
  const ports = { "30141/tcp": [binding] };
  assert.equal(loopbackOrigin(ports), "http://127.0.0.1:54199");
  for (const change of [{ HostIp: "0.0.0.0" }, { HostIp: "::" }, { HostPort: "65536" }, { HostPort: "0" }]) {
    assert.throws(() => loopbackOrigin({ "30141/tcp": [{ ...binding, ...change }] }));
  }
  assert.throws(() => loopbackOrigin({ ...ports, "8080/tcp": [binding] }));
});
