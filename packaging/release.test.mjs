import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";

const workflow = (name) => load(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
const desktop = workflow("desktop");
const publish = workflow("publish");
const release = desktop.jobs.release;
const check = publish.jobs["check-tag"];
const repo = "littlecabbage/pi-web-desktop";
const packageName = "@littlecabbage/pi-wb-desktop";
const commit = "a".repeat(40);
const version = "0.26.0";
const tag = `v${version}`;
const assets = ["pi-wb-desktop.tgz", ...["Pi-Web-Desktop-macos", "Pi-Web-Desktop-windows", "Pi-WB-Menu-macos"].flatMap((app) =>
  ["arm64", "x64"].map((arch) => `${app}-${arch}.zip`))];
const bash = { skip: process.platform === "win32" };

test("main only checks/builds; only a new version tag can enter the single write job", () => {
  const ci = workflow("ci");
  assert.deepEqual(ci.on, { push: { branches: ["main"] }, pull_request: { branches: ["main"] } });
  assert.deepEqual(ci.permissions, { contents: "read" });
  assert.deepEqual(desktop.on, { push: { branches: ["main"], tags: ["v*"] } });
  assert.deepEqual(desktop.permissions, { contents: "read" });
  assert.deepEqual(Object.keys(desktop.jobs).filter((key) => desktop.jobs[key].permissions), ["release"]);
  assert.equal(desktop.jobs.package.if, "github.event.deleted == false");
  const [checkout] = desktop.jobs.package.steps;
  assert.equal(checkout.with.ref, "${{ github.sha }}");
  assert.equal(checkout.with["persist-credentials"], false);
  assert.deepEqual(release.needs, ["package", "macos", "windows"]);
  assert.deepEqual(release.permissions, { contents: "write" });
  assert.ok(release.if.includes(`github.repository == '${repo}'`));
  assert.match(release.if, /github\.ref_type == 'tag' && startsWith\(github\.ref, 'refs\/tags\/v'\)/);
  assert.match(release.if, /github\.event\.created && !github\.event\.deleted && !github\.event\.forced/);
  assert.doesNotMatch(release.if, /\|\||always\(/);
  assert.equal(release.concurrency.group, "desktop-releases");
  assert.deepEqual(release.steps[0].with, { pattern: "pi-{web-desktop,wb-menu}-*", "merge-multiple": true });
  assert.doesNotMatch(JSON.stringify(desktop), /npm (version|publish)|--clobber|release edit|--draft=false|--latest/);
});

test("registry writes are opt-in, isolated and bound to the reviewed package or pinned commit", () => {
  assert.deepEqual(Object.keys(publish.on), ["workflow_dispatch"]);
  const { tag, target } = publish.on.workflow_dispatch.inputs;
  assert.ok(tag.required && target.required);
  assert.deepEqual(target.options, ["npm", "ghcr"]);
  assert.deepEqual(publish.permissions, { contents: "read" });
  assert.ok(check.if.includes(`github.repository == '${repo}'`));
  assert.match(check.if, /github.ref == 'refs\/heads\/main'/);
  assert.equal(check.steps[1].with.ref, "${{ steps.release.outputs.commit }}");
  const { npm, container } = publish.jobs;
  assert.equal(npm.needs, "check-tag");
  assert.equal(container.needs, "check-tag");
  assert.equal(npm.if, "inputs.target == 'npm'");
  assert.equal(container.if, "inputs.target == 'ghcr'");
  assert.deepEqual(npm.permissions, { contents: "read", "id-token": "write" });
  assert.deepEqual(container.permissions, { contents: "read", packages: "write" });
  assert.match(npm.steps.at(-1).run, /^npm publish .\/pi-wb-desktop\.tgz --access public/);
  assert.equal(container.steps[0].with.ref, "${{ needs.check-tag.outputs.commit }}");
  assert.equal(container.env.IMAGE, `ghcr.io/${repo}`);
  assert.equal(container.steps.at(-1).with.platforms, "linux/amd64,linux/arm64");
});

test("Pages only assembles the site and its scene on a main dispatch", () => {
  const site = workflow("site-pages");
  assert.deepEqual(site.on, { workflow_dispatch: null });
  assert.deepEqual(site.permissions, { contents: "read" });
  assert.ok(site.jobs.build.if.includes(`github.repository == '${repo}'`));
  assert.match(site.jobs.build.if, /github.ref == 'refs\/heads\/main'/);
  assert.equal(site.jobs.deploy.needs, "build");
  assert.deepEqual(site.jobs.deploy.permissions, { pages: "write", "id-token": "write" });
  assert.doesNotMatch(JSON.stringify(site), /demo|PAGES_BASE_PATH/);
  const { steps } = site.jobs.build;
  assert.ok(steps.some((s) => s["working-directory"] === "site/scene" && s.run.includes("npm run build")));
  assert.match(steps.at(-2).run, /cp site\/scene\/dist\/scene\.mjs _site\/scene\.mjs/);
  assert.equal(steps.at(-1).with.path, "_site");
});

// Execute the actual workflow scripts with fixture files and shell functions.
// No runner credentials, checkout, repository writes, or network calls.
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pi-wb-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

function run(cwd, script, env = {}, fail = false) {
  const output = join(cwd, "output");
  writeFileSync(output, "");
  const result = spawnSync("bash", ["--norc", "-ec", script], {
    cwd, encoding: "utf8",
    env: { PATH: process.env.PATH, GITHUB_REPOSITORY: repo, GH_REPO: repo, COMMIT: commit,
      GITHUB_SHA: commit, VERSION: version, TAG: tag, GITHUB_REF: `refs/tags/${tag}`, GITHUB_REF_TYPE: "tag",
      GITHUB_OUTPUT: output, GITHUB_ENV: output, ...env },
  });
  assert.ifError(result.error);
  assert.equal(result.status === 0, !fail, result.stdout + result.stderr);
  return result.stdout + readFileSync(output, "utf8");
}

test("builds preserve package.json and reject a mismatched tag or checkout", bash, (t) => {
  const cwd = fixture(t);
  const root = { name: packageName, version };
  writeFileSync(join(cwd, "package.json"), JSON.stringify(root));
  writeFileSync(join(cwd, "package-lock.json"), JSON.stringify({ ...root, packages: { "": root } }));
  const step = desktop.jobs.package.steps.find((s) => s.id === "version");
  const script = `git() { echo "$COMMIT"; }\n` + step.run;
  for (const ref of [{}, { GITHUB_REF_TYPE: "branch", GITHUB_REF: "refs/heads/main" }]) {
    assert.equal(run(cwd, script, ref), `version=${version}\ncommit=${commit}\n`);
  }
  run(cwd, script, { GITHUB_REF: "refs/tags/v0.26.1" }, true);
  run(cwd, script, { COMMIT: "b".repeat(40) }, true);
  writeFileSync(join(cwd, "package-lock.json"), JSON.stringify({ ...root, packages: { "": { ...root, version: "0.25.0" } } }));
  run(cwd, script, {}, true);
});

function draft(t, { missing, env, fail } = {}) {
  const cwd = fixture(t);
  for (const file of assets) if (file !== missing) writeFileSync(join(cwd, file), "test");
  const stub = `
    gh() {
      case "$1 $2 $3" in
        "api --paginate repos/$GH_REPO/releases?per_page=100") echo "$RELEASES"; [[ "$ERROR" != list ]] ;;
        "api repos/$GH_REPO/commits/tags/$TAG --jq") echo "$TAG_SHA" ;;
        "release create $TAG") echo "$*"; [[ "$ERROR" != upload ]] ;;
        *) echo "unexpected gh $*" >&2; return 1 ;;
      esac
    }
  `;
  return run(cwd, stub + release.steps.at(-1).run, { RELEASES: "", ERROR: "", TAG_SHA: commit, ...env }, fail);
}

test("the first tag and a newer tag each create just one seven-file draft for that commit", bash, (t) => {
  for (const RELEASES of ["", "v0.9.0\nv0.25.99"]) {
    const result = draft(t, { env: { RELEASES } }).trim().split("\n");
    assert.equal(result.length, 1);
    assert.ok(result[0].startsWith(`release create ${tag} --verify-tag --draft --target ${commit} `));
    assert.deepEqual(result[0].split(" ").slice(-7), assets);
  }
});

test("incomplete, duplicate, moved and stale releases fail closed, including API failures", bash, (t) => {
  for (const missing of assets) assert.doesNotMatch(draft(t, { missing, fail: true }), /release create/);
  for (const env of [{ RELEASES: tag }, { RELEASES: "v0.25.0\nv0.100.0" }, { ERROR: "list" },
    { TAG_SHA: "b".repeat(40) }, { GITHUB_SHA: "c".repeat(40) }, { GITHUB_REF: "refs/heads/main" }, { VERSION: "0.25.0" }]) {
    assert.doesNotMatch(draft(t, { env, fail: true }), /release create/);
  }
  assert.match(draft(t, { env: { ERROR: "upload" }, fail: true }), /--draft/);
});

test("manual publishing rejects unpublished, older or retargeted releases and unverified tarballs", bash, (t) => {
  const cwd = fixture(t);
  const digest = "b".repeat(64);
  const latest = { tag_name: tag, target_commitish: commit, draft: false, prerelease: false,
    assets: [{ name: assets[0], digest: `sha256:${digest}` }] };
  const script = `
    gh() {
      case "$2" in
        "repos/$GH_REPO/releases/latest") echo "$LATEST" ;;
        "repos/$GH_REPO/commits/tags/$TAG") echo "$COMMIT" ;;
        *) return 1 ;;
      esac
    }
  ` + check.steps[0].run;
  const env = { LATEST: JSON.stringify(latest) };
  assert.equal(run(cwd, script, env), `commit=${commit}\nversion=${version}\ndigest=${digest}\n`);
  for (const change of [{ draft: true }, { prerelease: true }, { tag_name: "v0.26.1" }, { target_commitish: "main" }, { assets: [] }]) {
    run(cwd, script, { LATEST: JSON.stringify({ ...latest, ...change }) }, true);
  }
  run(cwd, script, { ...env, TAG: "main" }, true);
  const verify = 'git() { echo "$COMMIT"; }\n' + check.steps.at(-1).run;
  const manifest = { name: packageName, version, bin: { "pi-wb": "bin/pi-web.js" } };
  writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
  run(cwd, verify);
  run(cwd, verify, { VERSION: "0.25.0" }, true);
});

test("registry checks reject duplicate or newer versions by numeric components", bash, (t) => {
  const cwd = fixture(t);
  const npm = `
    gh() { [[ "$*" == "release download v$VERSION --pattern pi-wb-desktop.tgz" ]]; }
    sha256sum() { grep -Fx "$DIGEST  pi-wb-desktop.tgz"; }
    tar() { echo "$MANIFEST"; }
    npm() { echo "$VERSIONS"; }
  ` + publish.jobs.npm.steps[1].run;
  const container = `
    gh() {
      case "$3" in
        *packages\\?*) echo pi-web-desktop ;;
        */container/pi-web-desktop/versions\\?*) echo "$TAGS" ;;
        *) return 1 ;;
      esac
    }
  ` + publish.jobs.container.steps[1].run;
  const manifest = { name: packageName, version, bin: { "pi-wb": "bin/pi-web.js" } };
  for (const other of ["0.9.0", version, "0.100.0"]) {
    const fail = other !== "0.9.0";
    run(cwd, npm, { DIGEST: "test", MANIFEST: JSON.stringify(manifest), VERSIONS: JSON.stringify([other]) }, fail);
    run(cwd, container, { GITHUB_REPOSITORY_OWNER: "littlecabbage", OWNER_TYPE: "User", TAGS: `latest\n0.9\n${other}` }, fail);
  }
  run(cwd, npm, { DIGEST: "test", MANIFEST: JSON.stringify({ ...manifest, version: "0.25.0" }), VERSIONS: "[]" }, true);
});
