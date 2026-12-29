import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";
import pkg from "../package.json" with { type: "json" };

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const workflow = (name) => load(read(`.github/workflows/${name}.yml`));

const desktop = workflow("desktop");
const assets = ["pi-web.tgz", ...["macos", "windows"].flatMap((os) =>
  ["arm64", "x64"].map((arch) => `Pi-Web-${os}-${arch}.zip`)),
  "Pi-Web-Desktop-macos-arm64.zip", "Pi-Web-Desktop-macos-x64.zip"];

test("only merged PRs to dev-zengzihui and explicit version tags build releases", () => {
  assert.deepEqual(desktop.on, {
    push: { branches: ["dev-zengzihui"], tags: ["v*"] },
  });
  assert.deepEqual(workflow("publish").on, { push: { tags: ["v*"] } });
  assert.deepEqual(desktop.permissions, { contents: "read" });
  const job = desktop.jobs.package;
  assert.equal(desktop.jobs.source.if, "github.event.deleted == false");
  assert.equal(job.needs, "source");
  assert.equal(job.if, "github.ref_type == 'tag' || needs.source.outputs.pr != ''");
  assert.equal(job.outputs.pr, "${{ needs.source.outputs.pr }}");
  assert.equal(desktop.jobs.release.steps.at(-1).env.PR_NUMBER, "${{ needs.package.outputs.pr }}");
  const [checkout] = job.steps;
  assert.equal(checkout.with.ref, "${{ github.sha }}");
  assert.equal(checkout.with["fetch-depth"], 0);
  assert.equal(checkout.with["persist-credentials"], false);
  assert.match(job.steps.find((s) => s.id === "version").run, /git rev-list --first-parent --count HEAD/);
  assert.doesNotMatch(JSON.stringify(desktop), /pull_request\.head|npm publish/);
});

test("only the exact merged commit, repository and branch enable a push release", { skip: process.platform === "win32" }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pi-web-source-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = join(dir, "output");
  const [step] = desktop.jobs.source.steps;
  assert.equal(step.if, "github.ref_type == 'branch'");
  assert.match(step.run, /select\(\.merged_at\)/);
  const sha = "b".repeat(40);
  const stub = `
    sleep() { :; }
    gh() { echo "$PULLS"; }
  `;
  for (const [pulls, expected] of [
    ["", ""],
    [`4 ${"a".repeat(40)} owner/repo dev-zengzihui`, ""],
    [`4 ${sha} other/repo dev-zengzihui`, ""],
    [`4 ${sha} owner/repo main`, ""],
    [`4 ${sha} owner/repo main\n5 ${sha} owner/repo dev-zengzihui`, "pr=5"],
  ]) {
    writeFileSync(output, "");
    const result = spawnSync("bash", ["--norc", "-c", stub + step.run], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, GITHUB_SHA: sha, PULLS: pulls, GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: "owner/repo", GITHUB_REF_NAME: "dev-zengzihui" },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(output, "utf8").trim(), expected);
  }
});

test("the four platform packages use the published tarball and its packaging sources", () => {
  const uploads = desktop.jobs.package.steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.equal(uploads.find((s) => s.with.name === "pi-web-npm").with.path, "pi-web.tgz");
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
    assert.equal(app.on.workflow_call.inputs["use-package"].type, "boolean");
    assert.match(app.concurrency.group, /github\.run_id/);
    const { steps, env } = app.jobs.build;
    assert.equal(env.PI_WEB_TARBALL, "pi-web.tgz");
    const downloads = steps.filter((step) => step.uses?.startsWith("actions/download-artifact@"));
    assert.deepEqual(downloads.map((step) => step.with.name), ["desktop-sources", "pi-web-npm"]);
    assert.ok(downloads.every((s) => s.if === "inputs.use-package"));
    assert.equal(steps.find((s) => s.run?.includes("npm run build")).if, "${{ !inputs.use-package }}");
    for (const arch of ["arm64", "x64"]) {
      const zip = steps.find((s) => s.with?.name === `pi-web-${os}-${arch}`);
      assert.equal(zip.with.path, `packaging/${os}/out/Pi-Web-${os}-${arch}.zip`);
      assert.equal(zip.with["if-no-files-found"], "error");
      assert.equal(zip.with.overwrite, true);
    }
  }
  const release = desktop.jobs.release;
  assert.deepEqual(release.needs, ["package", "macos", "windows"]);
  assert.deepEqual(release.permissions, { contents: "write" });
  assert.equal(release.concurrency.queue, "max");
  assert.deepEqual(release.steps[0].with, { pattern: "pi-web-*", "merge-multiple": true });
});

test("the standalone macOS apps reuse the matching archives and reach the release job", () => {
  const mac = workflow("macos-app");
  assert.ok(mac.on.pull_request.paths.includes("desktop/**"));
  const steps = mac.jobs.build.steps;
  for (const arch of ["arm64", "x64"]) {
    const source = steps.findIndex((s) => s.run === "ARCH=" + arch + " bash packaging/macos/build-app.sh");
    const build = steps.findIndex((s) => s.run === "bash desktop/package-macos.sh " + arch);
    const upload = steps.findIndex((s) => s.with?.name === "pi-web-desktop-macos-" + arch);
    assert.ok(source >= 0 && build > source && upload > build, arch);
    const output = steps[upload].with;
    const zip = "Pi-Web-Desktop-macos-" + arch + ".zip";
    assert.equal(output.path, "desktop/out/" + zip);
    assert.equal(output["if-no-files-found"], "error");
    assert.equal(output.overwrite, true);
    assert.ok(assets.includes(zip));
  }
});

test("macOS architecture checks pass the file before Xcode's variadic -verify_arch", () => {
  for (const path of ["desktop/build-macos.sh", "desktop/package-macos.sh"]) {
    const checks = read(path).split("\n").filter((line) => line.startsWith("lipo "));
    assert.ok(checks.length > 0, path);
    for (const check of checks) assert.match(check, /^lipo "[^"]+" -verify_arch "\$cpu"$/);
  }
});

// Run the actual release step against local files and a fake gh. No network or credentials.
function publish(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pi-web-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const asset of assets) {
    if (asset !== options.missing) writeFileSync(join(dir, asset), "test");
  }
  const stub = `
    gh() {
      case "$1 $2" in
        "api graphql") echo "$LATEST" ;;
        "api repos/test/repo/git/matching-refs/tags/v0.25.10") echo "$TAG_SHA" ;;
        "release view") [[ -n "$DRAFT" ]] || return 1; echo "$COMMIT $DRAFT" ;;
        "release upload") echo "$*"; [[ "$FAIL_UPLOAD" != yes ]] ;;
        "release create"|"release edit") echo "$*" ;;
        *) echo "unexpected gh $*" >&2; return 1 ;;
      esac
    }
  `;
  const result = spawnSync("bash", ["-c", stub + desktop.jobs.release.steps.at(-1).run], {
    cwd: dir, encoding: "utf8",
    env: {
      PATH: process.env.PATH, GH_REPO: "test/repo", PR_NUMBER: "42", COMMIT: "a".repeat(40),
      GITHUB_REF_TYPE: "branch", VERSION: "0.25.10", LATEST: "", DRAFT: "",
      FAIL_UPLOAD: "", TAG_SHA: "", ...options.env,
    },
  });
  assert.ifError(result.error);
  assert.equal(result.status, options.fail ? 1 : 0, result.stderr + result.stdout);
  return result.stdout;
}

test("the merged commit gets seven assets before promotion, including the first release", { skip: process.platform === "win32" }, (t) => {
  const output = publish(t).trim().split("\n").filter((line) => line.startsWith("release "));
  assert.ok(output[0].startsWith("release create v0.25.10 --draft --target " + "a".repeat(40)));
  assert.equal(output[1], `release upload v0.25.10 ${assets.join(" ")} --clobber`);
  assert.equal(output[2], "release edit v0.25.10 --draft=false --latest=true");
  assert.match(publish(t, { env: { LATEST: "v0.25.9" } }), /--latest=true/);
});

test("failed or incomplete uploads never publish and retries preserve newer releases", { skip: process.platform === "win32" }, (t) => {
  for (const missing of assets) assert.doesNotMatch(publish(t, { missing, fail: true }), /release create/);
  assert.doesNotMatch(publish(t, { env: { FAIL_UPLOAD: "yes" }, fail: true }), /release edit/);
  assert.doesNotMatch(publish(t, { env: { TAG_SHA: "b".repeat(40) }, fail: true }), /release create/);
  const resumed = publish(t, { env: { DRAFT: "true", LATEST: "v0.25.11" } });
  assert.doesNotMatch(resumed, /release create/);
  assert.match(resumed, /--draft=false --latest=false/);
  assert.doesNotMatch(publish(t, { env: { DRAFT: "false" } }), /release (create|upload|edit)/);
  assert.doesNotMatch(publish(t, { env: { GITHUB_REF_TYPE: "tag" } }), /release edit/);
});

test("all install guides and site downloads use the same release assets", () => {
  const repo = "littlecabbage/pi-web";
  const base = `https://github.com/${repo}/releases/latest/download/`;
  const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];
  for (const os of ["macos", "windows"]) {
    const files = [...guides, `docs/${os}-app.md`, `docs/${os}-app.zh-CN.md`, "site/index.html"];
    for (const path of files) {
      const content = read(path);
      for (const zip of assets.filter((name) => name.startsWith(`Pi-Web-${os}-`))) {
        assert.ok(content.includes(base + zip), `${path} missing ${zip}`);
      }
      assert.ok(!content.includes("agegr/pi-web/releases/"), path);
    }
  }
  assert.ok(read("site/main.js").includes(`const REPO = "${repo}"`));
  for (const path of [...guides, "site/index.html", "site/main.js"]) {
    assert.ok(read(path).includes(base + "pi-web.tgz"), path);
  }
});

test("the native launchers start this npm package and update from this repository", () => {
  const repo = pkg.repository.url.replace(/^git\+https:\/\/github.com\//, "").replace(/\.git$/, "");
  const feed = `https://api.github.com/repos/${repo}/releases/latest`;
  const mac = read("packaging/macos/launcher/main.swift");
  const windows = read("packaging/windows/launcher/Program.cs");
  for (const launcher of [mac, windows]) assert.ok(launcher.includes(`https://github.com/${repo}/releases`));
  assert.ok(mac.includes(`app/node_modules/${pkg.name}/bin/pi-web.js`));
  assert.ok(windows.includes(`"node_modules", "${pkg.name.split("/").join('", "')}", "bin", "pi-web.js"`));
  assert.ok(read("packaging/macos/launcher/updater.swift").includes(feed));
  assert.ok(read("packaging/windows/launcher/Support.cs").includes(feed));
});
