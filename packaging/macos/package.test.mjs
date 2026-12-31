import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";

const repo = join(import.meta.dirname, "../..");
const name = "Pi Web Desktop";
const image = "Pi-Web-Desktop-macos-arm64.dmg";
const pkg = { name: "@littlecabbage/pi-web-desktop", version: "1.2.3", bin: { "pi-web-desktop": "bin/pi-web.js" } };

test("the native runner packages this run's tarball and uploads only the checked DMG", () => {
  const workflow = load(readFileSync(join(repo, ".github/workflows/macos-app.yml"), "utf8"));
  const job = workflow.jobs.build;
  assert.equal(job["runs-on"], "macos-15");
  assert.equal(job.env.PI_WEB_DESKTOP_TARBALL, "pi-web-desktop.tgz");
  const downloads = job.steps.filter((s) => s.uses?.startsWith("actions/download-artifact@"));
  assert.deepEqual(downloads.map((s) => s.with.name), ["desktop-sources", "pi-web-desktop-npm"]);
  assert.ok(downloads.every((s) => s.if === "inputs.use-package"));
  assert.equal(job.steps.find((s) => s.run?.includes("npm pack")).if, "${{ !inputs.use-package }}");
  const build = job.steps.findIndex((s) => s.run === "bash apps/desktop/package-macos.sh");
  assert.ok(build > 0 && job.steps.slice(0, build).some((s) => s.run?.includes("apps/desktop/ci-version.mjs")));
  const uploads = job.steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.deepEqual(uploads.map((s) => s.with), [{
    name: "pi-web-desktop-macos-arm64", path: `apps/desktop/out/${image}`, "if-no-files-found": "error", overwrite: true,
  }]);
  assert.ok(job.steps.indexOf(uploads[0]) > build && !job.steps[build]["continue-on-error"]);
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "fixture with spaces-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (file, text, mode) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text, { mode });
  };
  const tool = (file, code) => put("tools/" + file, "#!/bin/bash\nset -eu\n" + code, 0o755);
  const run = (script, args, env = {}) => spawnSync("bash", [script, ...args], {
    cwd: dir, encoding: "utf8", env: {
      PATH: `${dir}/tools:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, TMPDIR: dir,
      PI_WEB_DESKTOP_TARBALL: "local build.tgz", PI_WEB_TARBALL: "unused.tgz", ...env,
    },
  });
  const pack = (manifest) => {
    put("package/package.json", JSON.stringify(manifest));
    execFileSync("tar", ["-czf", "local build.tgz", "package"], { cwd: dir });
  };
  for (const cmd of ["curl", "npm", "cargo", "hdiutil"]) tool(cmd, `echo 'Unexpected ${cmd}' >&2; exit 1`);
  return { dir, put, tool, run, pack };
}

test("bad tarball identity, bin, version or Node checksum stops packaging before installation", {
  skip: process.platform === "win32",
}, (t) => {
  const { dir, pack, run, tool } = fixture(t);
  const build = (env) => run(join(import.meta.dirname, "build-payload.sh"), [dir, pkg.version], env);
  for (const change of [{ name: "another-app" }, { bin: {} }, { version: "1.2.4" }]) {
    pack({ ...pkg, ...change });
    const result = build();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Expected (tarball for )?@littlecabbage\/pi-web-desktop/);
    assert.ok(!existsSync(join(dir, "payload")));
  }
  pack(pkg);
  tool("curl", `case "$2" in
    *.tar.gz) echo broken > "$2" ;;
    *) printf '%064d  node-v24.0.0-darwin-arm64.tar.gz\\n' 0 > "$2" ;;
  esac`);
  const result = build({ NODE_VERSION: "24.0.0", PI_WEB_DESKTOP_TARBALL: "", PI_WEB_TARBALL: "local build.tgz" });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /node-v24\.0\.0-darwin-arm64\.tar\.gz: FAILED/);
});

// Exercise the actual scripts and plists, without downloading, installing,
// compiling, mounting a volume or opening a window on the test machine.
test("the mounted app has the shell's resource layout and is detached even when smoke fails", {
  skip: process.platform !== "darwin" || process.arch !== "arm64",
}, (t) => {
  const { dir, put, tool, run, pack } = fixture(t);
  for (const file of ["apps/desktop/build-macos.sh", "apps/desktop/package-macos.sh", "packaging/macos/build-payload.sh",
    "packaging/exit-with-app.cjs", "apps/desktop/bootstrap.cjs"]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(repo, file), join(dir, file));
  }
  put("package.json", JSON.stringify(pkg));
  put("apps/desktop/src-tauri/Cargo.toml", `version = "${pkg.version}"`);
  put("apps/desktop/src-tauri/tauri.conf.json", JSON.stringify({ productName: name,
    identifier: "io.github.littlecabbage.pi-web-desktop", bundle: { macOS: { minimumSystemVersion: "13.5" } } }));
  put("node/bin/node", "#!/bin/bash\necho v24.0.0", 0o755);
  for (const cli of ["npm", "npx"]) put(`node/lib/node_modules/npm/bin/${cli}-cli.js`, "// stub", 0o755);
  put("package/bin/pi-web.js", "// launcher");
  put("package/apps/cli/dist/main.mjs", "// cli");
  put("package/apps/server/dist/server.mjs", "// server");
  put("package/apps/web/dist/index.html", "<html></html>");
  pack(pkg);
  tool("npm", `mods="$3/node_modules"
    mkdir -p "$mods/@earendil-works/pi-tui/native" "$mods/node-pty/prebuilds/other" "$mods/node-pty/prebuilds/darwin-arm64"
    touch "$mods/node-pty/prebuilds/darwin-arm64/spawn-helper"
    mkdir -p "$mods/${pkg.name}"
    tar -xzf "\${!#}" --strip-components 1 -C "$mods/${pkg.name}"`);
  tool("cargo", `target="\${!#}"
    [[ "$target" == "\${CARGO_TARGET_DIR:-$PWD/apps/desktop/src-tauri/target}" ]]
    mkdir -p "$target/aarch64-apple-darwin/release"
    echo binary > "$target/aarch64-apple-darwin/release/pi-web-desktop"`);
  tool("lipo", `if [[ "$1" == -archs ]]; then echo arm64; else [[ -s "$1" && "$2 $3" == '-verify_arch arm64' ]]; fi`);
  tool("otool", "printf 'cmd LC_BUILD_VERSION\\n minos 13.5\\n'");
  tool("codesign", "exit 0");
  tool("sips", "exit 0");
  tool("iconutil", `echo icon > "\${!#}"`);
  tool("hdiutil", `echo "$1" >> trace
    case "$1" in
      create) [[ "$4" == -srcfolder ]]; echo image > "\${!#}" ;;
      verify) test -s "$2" ;;
      attach) [[ "$2" == -readonly && "$4" == -mountpoint ]]; cp -R "$5/../root/." "$5/" ;;
      detach) test -d "$2" ;;
    esac`);
  put("apps/desktop/smoke.mjs", `import { appendFileSync } from 'node:fs';
    if (!process.argv[2].endsWith('/volume/Pi Web Desktop.app')) throw Error('Not the mounted app');
    appendFileSync('trace', 'smoke\\n');
    if (process.env.FAIL_SMOKE) process.exit(1);`);
  for (const env of [{ FAIL_SMOKE: "1" }, { CARGO_TARGET_DIR: "custom target" }]) {
    put("trace", "");
    const result = run("apps/desktop/package-macos.sh", [], { NODE_DIR: "node", ...env });
    assert.equal(result.status === 0, !env.FAIL_SMOKE, result.stdout + result.stderr);
    assert.equal(readFileSync(join(dir, "trace"), "utf8"), "create\nverify\nattach\nsmoke\ndetach\n", result.stdout + result.stderr);
    const out = join(dir, "apps/desktop/out");
    assert.deepEqual(readdirSync(out).sort(), [name + ".app", ...(env.FAIL_SMOKE ? [] : [image])]);
    const resources = join(out, name + ".app/Contents/Resources");
    assert.ok(existsSync(join(resources, "bootstrap.cjs")));
    assert.ok(readFileSync(join(resources, "payload/payload-id"), "utf8").startsWith(pkg.version + "-"));
    assert.deepEqual(readdirSync(join(resources, "payload/app/node_modules/node-pty/prebuilds")), ["darwin-arm64"]);
  }
});
