import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";

const workflow = (name) => load(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8"));
const desktop = workflow("desktop");
const publish = workflow("publish");
const { verify, package: build, release } = desktop.jobs;
const preflight = verify.steps.find((s) => s.id === "version");
const pack = build.steps.find((s) => s.run?.includes("npm pack"));
const check = publish.jobs["check-tag"];
const repo = "littlecabbage/pi-web-desktop";
const commit = "a".repeat(40);
const previous = "b".repeat(40);
const version = "0.26.0";
const tag = `v${version}`;
const manifest = { name: "@littlecabbage/pi-web-desktop", version, bin: { "pi-web-desktop": "bin/pi-web.js" } };
const assets = ["pi-web-desktop.tgz", "Pi-Web-Desktop-macos-arm64.dmg",
  "Pi-Web-Desktop-windows-x64-Setup.exe", "Pi-Web-Desktop-windows-arm64-Setup.exe",
  "Pi-Web-Desktop-windows-x64-Portable.zip", "Pi-Web-Desktop-windows-arm64-Portable.zip"];
const bash = { skip: process.platform === "win32" };

test("Desktop runs checks and e2e once on the exact build SHA; PRs still run CI independently", () => {
  const ci = workflow("ci");
  assert.deepEqual(ci.on, { workflow_call: null, pull_request: { branches: ["dev-refactor"] } });
  assert.deepEqual(ci.permissions, { contents: "read" });
  assert.deepEqual(desktop.jobs.ci, { needs: "verify", uses: "./.github/workflows/ci.yml" });
  assert.equal(build.needs, "verify");
  assert.match(ci.concurrency.group, /github.run_id/);
  for (const job of [verify, build, ci.jobs.checks, ci.jobs.e2e]) {
    const [checkout] = job.steps;
    assert.match(checkout.uses, /^actions\/checkout@/);
    assert.deepEqual(checkout.with, { ref: "${{ github.sha }}", "persist-credentials": false });
    assert.ok(!job["continue-on-error"] && job.steps.every((s) => !s["continue-on-error"]));
  }
  for (const [job, commands] of [[ci.jobs.checks, ["npm run lint", "npm run typecheck", "npm test"]],
    [ci.jobs.e2e, ["npm run build", "npm run test:e2e"]]]) {
    assert.ok(!job.if);
    for (const command of commands) assert.ok(job.steps.some((s) => s.run === command && !s.if), command);
  }
  // A clean core-only checkout can start with the committed full manifests.
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(scripts.pretypecheck, "npm run components:assemble");
  assert.equal(scripts.typecheck, "tsc --noEmit && npm run typecheck:workspaces");
  const e2e = ci.jobs.e2e.steps.find((step) => step.run === "npm run test:e2e");
  assert.equal(e2e.env.PI_WEB_DESKTOP_SKIP_VERSION_CHECK, "1");
  assert.deepEqual(release.needs, ["verify", "ci", "package", "macos", "windows"]);
});

test("only dev-refactor pushes and explicit dev-refactor dispatches can publish after CI and both platforms succeed", () => {
  assert.deepEqual(Object.keys(desktop.on), ["push", "workflow_dispatch"]);
  assert.deepEqual(desktop.on.push, { branches: ["dev-refactor"] });
  const { inputs } = desktop.on.workflow_dispatch;
  for (const key of ["tag", "confirm_sha"]) {
    assert.equal(inputs[key].required, true);
    assert.equal(inputs[key].type, "string");
    assert.equal(inputs[key].default, undefined);
  }
  for (const step of [preflight, release.steps.at(-1)]) {
    assert.equal(step.env.TAG, "${{ inputs.tag }}");
    assert.equal(step.env.CONFIRM_SHA, "${{ inputs.confirm_sha }}");
    assert.doesNotMatch(step.run, /\$\{\{/);
  }
  assert.deepEqual(desktop.permissions, { contents: "read" });
  assert.deepEqual(Object.keys(desktop.jobs).filter((key) => desktop.jobs[key].permissions), ["release"]);
  assert.match(verify.if, /github.ref == 'refs\/heads\/dev-refactor' &&/);
  assert.match(verify.if, /github.event_name == 'push' && !github.event.deleted/);
  assert.equal(pack.env.VERSION, "${{ needs.verify.outputs.version }}");
  assert.equal(release.steps.at(-1).env.VERSION, pack.env.VERSION);
  assert.equal(release.steps.at(-1).env.COMMIT, "${{ needs.verify.outputs.commit }}");
  assert.deepEqual(release.permissions, { contents: "write" });
  assert.equal(release.if.replace(/\s+/g, " "),
    `github.repository == '${repo}' && github.ref == 'refs/heads/dev-refactor' && needs.ci.result == 'success' && ` +
    "((github.event_name == 'push' && !github.event.deleted) || github.event_name == 'workflow_dispatch')");
  assert.deepEqual(release.concurrency, { group: "desktop-releases", queue: "max" });
  assert.doesNotMatch(JSON.stringify(desktop), /npm (version|publish)|--clobber|"packages":"write"/);
});

test("both platforms get the full source bundle but only four named artifacts enter the release", () => {
  const uploads = build.steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.ok(uploads.every((s) => s.with["if-no-files-found"] === "error" && s.with.overwrite));
  assert.equal(uploads.find((s) => s.with.name === "pi-web-desktop-npm").with.path, assets[0]);
  const sources = uploads.find((s) => s.with.name === "desktop-sources").with.path.trim().split("\n");
  assert.deepEqual(sources.sort(), ["package.json", "package-lock.json", "packaging/", "apps/desktop/", "public/icons/"].sort());
  for (const os of ["macos", "windows"]) {
    assert.equal(desktop.jobs[os].needs, "package");
    assert.equal(desktop.jobs[os].uses, `./.github/workflows/${os}-app.yml`);
    assert.equal(desktop.jobs[os].with["use-package"], true);
  }
  assert.deepEqual(release.steps[0].with, {
    pattern: "pi-web-desktop-{npm,macos-arm64,windows-x64,windows-arm64}", "merge-multiple": true,
  });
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
  assert.equal(npm.steps.at(-1).run, "npm publish ./pi-web-desktop.tgz --access public --ignore-scripts");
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
  const cwd = mkdtempSync(join(tmpdir(), "pi-web-desktop-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

function run(cwd, script, env = {}, fail = false) {
  const output = join(cwd, "output");
  writeFileSync(output, "");
  const result = spawnSync("bash", ["--norc", "-ec", script], {
    cwd, encoding: "utf8",
    env: { PATH: process.env.PATH, TMPDIR: cwd, GITHUB_REPOSITORY: repo, GH_REPO: repo, COMMIT: commit,
      GITHUB_SHA: commit, GITHUB_REF: "refs/heads/dev-refactor", GITHUB_EVENT_NAME: "workflow_dispatch",
      VERSION: version, TAG: tag, CONFIRM_SHA: commit, TAG_SHA: commit, HEAD_SHA: commit, ERROR: "",
      GITHUB_OUTPUT: output, GITHUB_ENV: output, ...env },
  });
  assert.ifError(result.error);
  assert.doesNotMatch(result.stderr, /unexpected gh |unbound variable|syntax error|command not found/);
  assert.equal(result.status === 0, !fail, result.stdout + result.stderr);
  return result.stdout + readFileSync(output, "utf8");
}

// Run the same negative cases on both sides of the build. Even a failed API
// call that emitted a plausible SHA must stop the run before any mutation.
const invalidDispatches = [
  { GITHUB_REF: "refs/heads/other" }, { GITHUB_REF: `refs/tags/${tag}` }, { GITHUB_REF: `refs/tags/${tag}`, GITHUB_EVENT_NAME: "push" },
  { GITHUB_EVENT_NAME: "pull_request" }, { TAG: "" }, { TAG: "nightly" }, { TAG: "v0.26.1" }, { TAG: "v0.26.0-rc1" },
  { CONFIRM_SHA: "" }, { CONFIRM_SHA: commit.slice(0, 7) }, { CONFIRM_SHA: previous },
  { COMMIT: previous }, { GITHUB_SHA: previous }, { HEAD_SHA: previous }, { TAG_SHA: previous },
  { TAG_SHA: previous, CONFIRM_SHA: previous }, { TAG_SHA: "" }, { ERROR: "tag" }, { ERROR: "head" },
];
const stableApi = `
  gh() {
    case "$*" in
      "api repos/$GH_REPO/commits/tags/$TAG --jq .sha") echo "$TAG_SHA"; [[ "$ERROR" != tag ]] ;;
      "api repos/$GH_REPO/git/ref/heads/dev-refactor --jq .object.sha") echo "$HEAD_SHA"; [[ "$ERROR" != head ]] ;;
      "api --paginate repos/$GH_REPO/releases?per_page=100 --jq .[].tag_name") echo "$RELEASES"; [[ "$ERROR" != list ]] ;;
      "release create "*) echo "$*" >> "$GITHUB_OUTPUT"; [[ "$ERROR" != upload ]] ;;
      *) echo "unexpected gh $*" >&2; return 1 ;;
    esac
  }
`;

test("preflight requires the reviewed dev-refactor SHA, an existing tag and matching npm and native versions", bash, (t) => {
  const cwd = fixture(t);
  const script = 'git() { [[ "$*" == "rev-parse HEAD" ]] && echo "$COMMIT"; }\n' + stableApi + preflight.run;
  const lock = { name: manifest.name, version, packages: { "": manifest } };
  writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
  writeFileSync(join(cwd, "package-lock.json"), JSON.stringify(lock));
  const native = join(cwd, "apps/desktop/src-tauri");
  mkdirSync(native, { recursive: true });
  const files = ["Cargo.toml", "Cargo.lock"];
  const crate = (v) => `name = "pi-web-desktop"\nversion = "${v}"\n`;
  for (const file of files) writeFileSync(join(native, file), crate(version));
  const expected = `version=${version}\ncommit=${commit}\n`;
  assert.equal(run(cwd, script), expected);
  assert.equal(run(cwd, script, { GITHUB_EVENT_NAME: "push", TAG: "", CONFIRM_SHA: "", ERROR: "tag" }), expected);
  for (const env of invalidDispatches) assert.doesNotMatch(run(cwd, script, env, true), /version=|commit=|release create/);
  for (const file of files) {
    writeFileSync(join(native, file), crate("0.25.0"));
    run(cwd, script, {}, true);
    writeFileSync(join(native, file), crate(version));
  }
  for (const change of [{ version: "0.25.0" }, { bin: {} }, { name: "other" }]) {
    writeFileSync(join(cwd, "package-lock.json"), JSON.stringify({ ...lock, packages: { "": { ...manifest, ...change } } }));
    run(cwd, script, {}, true);
  }
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")), manifest);
});

test("packing checks the actual tarball's package, executable and production build", bash, (t) => {
  const cwd = fixture(t);
  const script = `
    npm() {
      if [[ "$*" == "run package:cli -- ./cli-package" ]]; then return 0; fi
      [[ "$*" == "pack --silent ./cli-package" ]] || return 1
      tar -czf packed.tgz package || return 1
      echo packed.tgz
    }
  ` + pack.run;
  const root = join(cwd, "package");
  mkdirSync(join(root, "bin"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
  writeFileSync(join(root, "bin/pi-web.js"), "test");
  run(cwd, script, {}, true);
  for (const [name, entry] of [["cli", "main.mjs"], ["server", "server.mjs"], ["web", "index.html"]]) {
    const dir = join(root, "apps", name, "dist");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, entry), "test");
  }
  run(cwd, script);
  for (const change of [{ version: "0.25.0" }, { name: "other" }, { bin: { other: "bin/pi-web.js" } }]) {
    writeFileSync(join(root, "package.json"), JSON.stringify({ ...manifest, ...change }));
    run(cwd, script, {}, true);
  }
});

function stable(t, { missing, env, fail } = {}) {
  const cwd = fixture(t);
  for (const file of assets) if (file !== missing) writeFileSync(join(cwd, file), "test");
  return run(cwd, stableApi + release.steps.at(-1).run, { RELEASES: "", ...env }, fail);
}

test("only a confirmed first or newer stable version publishes the six files as Latest", bash, (t) => {
  for (const RELEASES of ["", "nightly\nv0.9.0\nv0.25.99"]) {
    const result = stable(t, { env: { RELEASES } }).trim().split("\n");
    assert.equal(result.length, 1);
    assert.ok(result[0].startsWith(`release create ${tag} --verify-tag --latest --target ${commit} `));
    assert.doesNotMatch(result[0], /--draft|--prerelease/);
    assert.deepEqual(result[0].split(" ").slice(-assets.length), assets);
  }
});

test("incomplete, duplicate, moved and stale releases fail closed, including API failures", bash, (t) => {
  for (const missing of assets) assert.doesNotMatch(stable(t, { missing, fail: true }), /release create/);
  for (const env of [...invalidDispatches, { RELEASES: tag }, { RELEASES: "v0.25.0\nv0.100.0" }, { ERROR: "list" },
    { VERSION: "0.25.0" }, { VERSION: "00.26.0", TAG: "v00.26.0" }]) {
    assert.doesNotMatch(stable(t, { env, fail: true }), /release create/);
  }
  assert.match(stable(t, { env: { ERROR: "upload" }, fail: true }), /--latest/);
});

const stage = "nightly-build-123-1";
const uploaded = assets.map((name) => ({ name, size: 4, state: "uploaded" }));
const oldRelease = { id: 10, tag_name: "nightly", draft: false, prerelease: true };

function nightly(t, { first = false, missing, env, fail } = {}) {
  const cwd = fixture(t);
  for (const file of assets) if (file !== missing) writeFileSync(join(cwd, file), "test");
  // Record only mutations. Execute the workflow's jq filters on simulated API responses.
  const stub = `
    gh() {
      case "$1 $2" in
        "api repos/$GH_REPO/git/ref/heads/dev-refactor")
          [[ "$ERROR" != head ]] || return 1
          if [[ -e uploaded ]]; then echo "$LAST_HEAD"; else echo "$HEAD_SHA"; fi ;;
        "api --paginate")
          [[ "$ERROR" != list ]] || return 1
          jq -r "$5" <<< "$RELEASES" ;;
        "api repos/$GH_REPO/git/matching-refs/tags/nightly")
          if [[ -e uploaded ]]; then echo "$LAST_TAG"; else echo "$OLD_SHA"; fi ;;
        "api repos/$GH_REPO/releases")
          echo "$*" >> "$GITHUB_OUTPUT"; echo 20 ;;
        "release upload")
          echo "$*" >> "$GITHUB_OUTPUT"; touch uploaded; [[ "$ERROR" != upload ]] ;;
        "api repos/$GH_REPO/releases/20")
          if [[ "$#" == 2 ]]; then echo "$DRAFT"; else echo "$PENDING"; fi ;;
        "api --method")
          echo "$*" >> "$GITHUB_OUTPUT"
          [[ "$ERROR" != publish || "$3 $4" != "PATCH repos/$GH_REPO/releases/20" ]] ;;
        *) echo "unexpected gh $*" >&2; return 1 ;;
      esac
    }
  `;
  return run(cwd, stub + release.steps.at(-1).run, {
    GITHUB_EVENT_NAME: "push", TAG: "", CONFIRM_SHA: "", GITHUB_RUN_ID: "123", GITHUB_RUN_ATTEMPT: "1",
    RELEASES: JSON.stringify(first ? [] : [oldRelease]), OLD_SHA: first ? "" : previous, LAST_TAG: first ? "" : previous,
    DRAFT: JSON.stringify({ tag_name: stage, draft: true, prerelease: true, assets: uploaded }),
    LAST_HEAD: commit, PENDING: "true", ...env,
  }, fail).trim().split("\n");
}

test("nightly only publishes the staged files as a prerelease, keeping Latest on stable", bash, (t) => {
  for (const first of [true, false]) {
    const lines = nightly(t, { first });
    assert.ok(lines[0].includes(`tag_name=${stage} -f target_commitish=${commit} -F draft=true -F prerelease=true`));
    assert.equal(lines[1], `release upload ${stage} ${assets.join(" ")}`);
    if (!first) {
      assert.ok(lines[2].includes(`PATCH repos/${repo}/git/refs/tags/nightly -f sha=${commit}`));
      assert.match(lines[3], /PATCH .*releases\/10 -F draft=true/);
      assert.match(lines.at(-1), /DELETE .*releases\/10$/);
    }
    assert.equal(lines.length, first ? 3 : 6);
    assert.ok(lines[first ? 2 : 4].includes(`PATCH repos/${repo}/releases/20 -f tag_name=nightly -f target_commitish=${commit} ` +
      "-F draft=false -F prerelease=true -f make_latest=false"));
  }
});

test("stale and repeated builds skip publication, protected or incomplete nightly builds fail safely", bash, (t) => {
  for (const env of [{ HEAD_SHA: previous }, { OLD_SHA: commit }]) {
    assert.doesNotMatch(nightly(t, { env }).join("\n"), /api |release upload/);
  }
  for (const missing of assets) assert.doesNotMatch(nightly(t, { missing, fail: true }).join("\n"), /api |release upload/);
  for (const env of [{ ERROR: "head" }, { ERROR: "list" }, { OLD_SHA: "" }, { RELEASES: "[]" },
    ...[{ draft: true }, { prerelease: false }, { immutable: true }].map((change) =>
      ({ RELEASES: JSON.stringify([{ ...oldRelease, ...change }]) }))]) {
    assert.doesNotMatch(nightly(t, { env, fail: true }).join("\n"), /api |release upload/);
  }
});

test("a failed or superseded upload discards only the private candidate", bash, (t) => {
  const badUploads = [uploaded.slice(1), [...uploaded, uploaded[0]], [{ ...uploaded[0], size: 0 }, ...uploaded.slice(1)]];
  const invalidDrafts = badUploads.map((assets) => ({ DRAFT: JSON.stringify({ tag_name: stage, draft: true, prerelease: true, assets }) }));
  for (const env of [{ LAST_HEAD: previous }, { LAST_TAG: commit }, { ERROR: "upload" }, ...invalidDrafts]) {
    const lines = nightly(t, { env, fail: !env.LAST_HEAD });
    assert.match(lines.at(-1), /DELETE .*releases\/20$/);
    assert.doesNotMatch(lines.join("\n"), /PATCH|releases\/10/);
  }
});

test("a rejected nightly switch restores the previous download, a lost response never deletes a live release", bash, (t) => {
  const rejected = nightly(t, { env: { ERROR: "publish" }, fail: true });
  assert.ok(rejected.at(-3).includes(`git/refs/tags/nightly -f sha=${previous}`));
  assert.ok(rejected.at(-2).includes(`releases/10 -f tag_name=nightly -f target_commitish=${previous} -F draft=false`));
  assert.match(rejected.at(-1), /DELETE .*releases\/20$/);
  const lost = nightly(t, { env: { ERROR: "publish", PENDING: "false" }, fail: true });
  assert.match(lost.at(-1), /PATCH .*releases\/20 /);
  assert.doesNotMatch(lost.join("\n"), /DELETE/);
});

test("manual publishing rejects unpublished, older or retargeted releases and unverified tarballs", bash, (t) => {
  const cwd = fixture(t);
  const digest = "b".repeat(64);
  const latest = { tag_name: tag, target_commitish: commit, draft: false, prerelease: false,
    assets: [{ ...uploaded[0], digest: `sha256:${digest}` }, ...uploaded.slice(1)] };
  const script = `
    gh() {
      case "$2" in
        "repos/$GH_REPO/releases/latest") echo "$LATEST" ;;
        "repos/$GH_REPO/commits/tags/$TAG") echo "$COMMIT" ;;
        "repos/$GH_REPO/compare/$COMMIT...$GITHUB_SHA") echo "$BASE" ;;
        *) echo "unexpected gh $*" >&2; return 1 ;;
      esac
    }
  ` + check.steps[0].run;
  const env = { LATEST: JSON.stringify(latest), GITHUB_REF: "refs/heads/main" };
  const expected = `commit=${commit}\nversion=${version}\ndigest=${digest}\n`;
  assert.equal(run(cwd, script, env), expected);
  const previousStable = { ...latest, tag_name: "v0.4.0", assets: latest.assets.slice(0, 4) };
  assert.equal(run(cwd, script, { ...env, LATEST: JSON.stringify(previousStable), TAG: "v0.4.0" }),
    expected.replace(version, "0.4.0"));
  run(cwd, script, { ...env, LATEST: JSON.stringify({ ...previousStable, tag_name: tag }) }, true);
  const advanced = { ...env, GITHUB_SHA: "c".repeat(40), BASE: commit };
  assert.equal(run(cwd, script, advanced), expected);
  run(cwd, script, { ...advanced, BASE: previous }, true);
  run(cwd, script, { ...env, GITHUB_REF: "refs/heads/other" }, true);
  for (const change of [{ draft: true }, { prerelease: true }, { tag_name: "v0.26.1" }, { target_commitish: "main" },
    { assets: uploaded }, { assets: latest.assets.slice(0, -1) }, { assets: [...latest.assets, uploaded[1]] }]) {
    run(cwd, script, { ...env, LATEST: JSON.stringify({ ...latest, ...change }) }, true);
  }
  run(cwd, script, { ...env, TAG: "main" }, true);
  const checkPackage = 'git() { echo "$COMMIT"; }\n' + check.steps.at(-1).run;
  writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
  run(cwd, checkPackage);
  run(cwd, checkPackage, { VERSION: "0.25.0" }, true);
});

test("registry checks reject duplicate or newer versions by numeric components", bash, (t) => {
  const cwd = fixture(t);
  const npm = `
    gh() { [[ "$*" == "release download v$VERSION --pattern pi-web-desktop.tgz" ]]; }
    sha256sum() { grep -Fx "$DIGEST  pi-web-desktop.tgz"; }
    tar() { echo "$MANIFEST"; }
    npm() { [[ "$*" == "view @littlecabbage/pi-web-desktop versions --json" ]] && echo "$VERSIONS"; }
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
  for (const other of ["0.9.0", version, "0.100.0"]) {
    const fail = other !== "0.9.0";
    run(cwd, npm, { DIGEST: "test", MANIFEST: JSON.stringify(manifest), VERSIONS: JSON.stringify([other]) }, fail);
    run(cwd, container, { GITHUB_REPOSITORY_OWNER: "littlecabbage", OWNER_TYPE: "User", TAGS: `latest\n0.9\n${other}` }, fail);
  }
  run(cwd, npm, { DIGEST: "test", MANIFEST: JSON.stringify({ ...manifest, version: "0.25.0" }), VERSIONS: "[]" }, true);
});
