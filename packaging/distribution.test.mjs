import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import test from "node:test";
import { load } from "js-yaml";
import pkg from "../package.json" with { type: "json" };

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = (name) => load(read(`.github/workflows/${name}.yml`));
const desktop = workflow("desktop");
const repo = "littlecabbage/pi-web-desktop";
const arches = ["arm64", "x64"];

// Both reusable workflows must consume the build from this run, not fetch a
// moving branch or silently fall back to the package on the npm registry.
test("all six native archives share the checked-out package and packaging sources", () => {
  const uploads = desktop.jobs.package.steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.equal(uploads.find((s) => s.with.name === "pi-web-desktop-npm").with.path, "pi-wb-desktop.tgz");
  const sources = uploads.find((s) => s.with.name === "desktop-sources").with.path.trim().split("\n");
  for (const path of ["package.json", "package-lock.json", "packaging/", "desktop/", "public/icons/icon-192.png", "public/icons/icon-512.png"]) {
    assert.ok(sources.includes(path), path);
  }
  for (const os of ["macos", "windows"]) {
    const job = desktop.jobs[os];
    assert.equal(job.needs, "package");
    assert.equal(job.uses, `./.github/workflows/${os}-app.yml`);
    assert.equal(job.with["use-package"], true);
    const app = workflow(os + "-app");
    assert.deepEqual(app.permissions, { contents: "read" });
    assert.deepEqual(app.on.pull_request.branches, ["main"]);
    assert.equal(app.on.workflow_call.inputs["use-package"].type, "boolean");
    assert.match(app.concurrency.group, /github\.run_id/);
    const { steps, env } = app.jobs.build;
    assert.equal(env.PI_WB_TARBALL, "pi-wb-desktop.tgz");
    const downloads = steps.filter((step) => step.uses?.startsWith("actions/download-artifact@"));
    assert.deepEqual(downloads.map((step) => step.with.name), ["desktop-sources", "pi-web-desktop-npm"]);
    assert.ok(downloads.every((s) => s.if === "inputs.use-package"));
    assert.equal(steps.find((s) => s.run?.includes("npm run build")).if, "${{ !inputs.use-package }}");
    assert.ok(steps.every((s) => !s["continue-on-error"]));
    const product = os === "macos" ? "Pi-WB-Menu" : "Pi-Web-Desktop";
    for (const arch of arches) {
      const zip = steps.find((s) => s.with?.name === `${product.toLowerCase()}-${os}-${arch}`);
      assert.equal(zip.with.path, `packaging/${os}/out/${product}-${os}-${arch}.zip`);
      assert.equal(zip.with["if-no-files-found"], "error");
      assert.equal(zip.with.overwrite, true);
    }
  }
});

test("release downloads all seven published artifacts and excludes packaging sources", () => {
  const { pattern } = desktop.jobs.release.steps[0].with;
  const jobs = [desktop.jobs.package, ...["macos", "windows"].map((os) => workflow(os + "-app").jobs.build)];
  const uploads = jobs.flatMap((job) => job.steps.filter((step) => step.uses?.startsWith("actions/upload-artifact@")));
  const selected = uploads.filter((step) => matchesGlob(step.with.name, pattern));
  assert.equal(selected.length, 7);
  assert.ok(selected.every((step) => step.with.name !== "desktop-sources"));
});

test("the macOS Desktop packaging gate runs after the matching Menu build", () => {
  const mac = workflow("macos-app");
  assert.ok(mac.on.pull_request.paths.includes("desktop/**"));
  const steps = mac.jobs.build.steps;
  const verify = steps.find((s) => s.run?.includes("CFBundleIdentifier")).run;
  assert.ok(verify.includes("CFBundleDisplayName"));
  for (const id of ["pi-wb-menu", "pi-wb-desktop"]) assert.ok(verify.includes("io.github.littlecabbage." + id));
  assert.ok(verify.includes("@littlecabbage/pi-wb-desktop/bin/pi-web.js"));
  for (const arch of arches) {
    const source = steps.findIndex((s) => s.run === "ARCH=" + arch + " bash packaging/macos/build-app.sh");
    const build = steps.findIndex((s) => s.run === "bash desktop/package-macos.sh " + arch);
    const upload = steps.findIndex((s) => s.with?.name === "pi-web-desktop-macos-" + arch);
    assert.ok(source >= 0 && build > source && upload > build, arch);
    const output = steps[upload].with;
    assert.equal(output.path, `desktop/out/Pi-Web-Desktop-macos-${arch}.zip`);
    assert.equal(output["if-no-files-found"], "error");
    assert.equal(output.overwrite, true);
  }
});

test("both Windows launchers are mandatory and x64 startup, update and loopback checks gate upload", () => {
  const { steps } = workflow("windows-app").jobs.build;
  const smoke = steps.findIndex((s) => s.shell === "powershell");
  for (const arch of arches) {
    const build = steps.findIndex((s) => s.run === `ARCH=${arch} REQUIRE_LAUNCHER=1 bash packaging/windows/build-app.sh`);
    const upload = steps.findIndex((s) => s.with?.name === `pi-web-desktop-windows-${arch}`);
    assert.ok(build >= 0 && build < smoke && smoke < upload);
  }
  const { run } = steps[smoke];
  for (const text of ["Pi Web Desktop\\Pi Web Desktop.exe", "@littlecabbage\\pi-wb-desktop\\bin\\pi-web.js",
    'VersionInfo.ProductName -ne "Pi Web Desktop"', "Pi WB Desktop\\Logs\\server.log",
    'Get-ItemProperty -Path $run)."Pi WB Desktop"', "C:\\moved\\Pi WB Desktop.exe",
    "PI_WB_UPDATE_URL", "PI_WB_NO_OPEN", "Pi-Web-Desktop-windows-x64.zip", "Stop-App $app",
    "-Name RemoteAccess -Value 1", 'Wait-Page "http://127.0.0.1:$port/"', "Get-NetTCPConnection",
    '$listen.Count -ne 1 -or $listen[0] -ne "127.0.0.1"', '$allowed -ne "200" -or $denied -ne "403"']) {
    assert.ok(run.includes(text), text);
  }
});

test("Compose serves the container through host loopback without requiring a web password", () => {
  const compose = read("compose.yaml");
  const service = load(compose).services["pi-wb-desktop"];
  assert.equal(service.environment.PI_WB_HOSTNAME, "0.0.0.0");
  assert.deepEqual(service.ports, ["127.0.0.1:${PI_WB_PORT:-${PI_WEB_PORT:-30141}}:30141"]);
  assert.doesNotMatch(compose + read(".env.example"), /PI_(?:WB|WEB)_PASSWORD/);
});

test("macOS architecture checks pass the file before Xcode's variadic -verify_arch", () => {
  for (const path of ["desktop/build-macos.sh", "desktop/package-macos.sh"]) {
    const checks = read(path).split("\n").filter((line) => line.startsWith("lipo "));
    assert.ok(checks.length > 0, path);
    for (const check of checks) assert.match(check, /^lipo "[^"]+" -verify_arch "\$cpu"$/);
  }
});

test("all install guides and site downloads use the same release assets", () => {
  const base = `https://github.com/${repo}/releases/latest/download/`;
  const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];
  for (const os of ["macos", "windows"]) {
    const files = [...guides, `docs/${os}-app.md`, `docs/${os}-app.zh-CN.md`, "site/index.html"];
    for (const path of files) {
      const content = read(path);
      for (const arch of arches) {
        const zip = `Pi-Web-Desktop-${os}-${arch}.zip`;
        assert.ok(content.includes(base + zip), `${path} missing ${zip}`);
      }
      assert.doesNotMatch(content, /(?:agegr|littlecabbage)\/pi-web\/releases\//, path);
    }
  }
  assert.ok(read("site/main.js").includes(`const REPO = "${repo}"`));
  for (const path of [...guides, "site/index.html", "site/main.js"]) {
    assert.ok(read(path).includes(base + "pi-wb-desktop.tgz"), path);
  }
});

test("the native launchers start this npm package and update from this repository", () => {
  assert.equal(pkg.name, "@littlecabbage/pi-wb-desktop");
  assert.equal(pkg.bin["pi-wb"], "bin/pi-web.js");
  assert.equal(pkg.repository.url, `git+https://github.com/${repo}.git`);
  const feed = `https://api.github.com/repos/${repo}/releases/latest`;
  const mac = read("packaging/macos/launcher/main.swift");
  const windows = read("packaging/windows/launcher/Program.cs");
  for (const launcher of [mac, windows]) assert.ok(launcher.includes(`https://github.com/${repo}/releases`));
  assert.ok(mac.includes(`app/node_modules/${pkg.name}/bin/pi-web.js`));
  assert.ok(windows.includes(`"node_modules", "${pkg.name.split("/").join('", "')}", "bin", "pi-web.js"`));
  assert.ok(read("packaging/macos/launcher/updater.swift").includes(feed));
  assert.ok(read("packaging/windows/launcher/Support.cs").includes(feed));
});
