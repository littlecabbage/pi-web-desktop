import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { load } from "js-yaml";
import { checkPe, payloadId } from "./check-stage.mjs";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const build = read("build-app.sh");
const installer = read("installer.iss");
const smoke = read("smoke.ps1");
const workflow = load(read("../../.github/workflows/windows-app.yml"));

test("both targets require matching PE machines and a GUI, not console, desktop executable", () => {
  const pe = Buffer.alloc(512);
  pe.write("MZ");
  pe.writeUInt32LE(128, 0x3c);
  pe.write("PE", 128);
  for (const [arch, machine] of [["x64", 0x8664], ["arm64", 0xaa64]]) {
    pe.writeUInt16LE(machine, 132);
    pe.writeUInt16LE(3, 128 + 24 + 68);
    checkPe(pe, arch, "node.exe");
    assert.throws(() => checkPe(pe, arch, "desktop", true), /GUI/);
    pe.writeUInt16LE(2, 128 + 24 + 68);
    checkPe(pe, arch, "desktop", true);
    assert.throws(() => checkPe(pe, arch === "x64" ? "arm64" : "x64", "desktop"), /expected/);
    const id = payloadId("1.2.3", arch);
    assert.match(id, /^1\.2\.3-(x64|arm64)-[a-f0-9]{24}$/);
    assert.notEqual(id, payloadId("1.2.3", arch));
  }
});

test("tarball selection respects legacy variables but never substitutes a different package", {
  skip: process.platform === "win32",
}, () => {
  // Exercise only the real selector, with no downloads, installs or writes.
  const select = build.slice(build.indexOf("version="), build.indexOf("crate="));
  const run = (env) => spawnSync("bash", ["--norc", "-ec", `
    tar() { printf '{"name":"%s","version":"1.0.2"}' "$fixture"; }
    ${select}
    printf '%s %s' "$version" "\${spec##*/}"
  `], { encoding: "utf8", env: { PATH: process.env.PATH, here: "packaging/windows", fixture: "@littlecabbage/pi-web-desktop",
    PI_WEB_VERSION: "1.0.0", ...env } });
  assert.equal(run({}).stdout, "1.0.0 pi-web-desktop@1.0.0");
  assert.equal(run({ PI_WEB_DESKTOP_VERSION: "1.0.1" }).stdout, "1.0.1 pi-web-desktop@1.0.1");
  const legacy = { PI_WEB_TARBALL: "legacy build.tgz" };
  assert.equal(run(legacy).stdout, "1.0.2 legacy build.tgz");
  assert.equal(run({ ...legacy, PI_WEB_DESKTOP_TARBALL: "pi-web-desktop.tgz" }).stdout, "1.0.2 pi-web-desktop.tgz");
  assert.match(run({ ...legacy, fixture: "other" }).stderr, /Expected tarball/);
});

test("per-user setup shares the single-instance mutex and limits recursive cleanup to owned payloads", () => {
  const mutex = "io.github.littlecabbage.pi-web-desktop-sim";
  assert.ok(installer.includes(`AppMutex=${mutex}`) && smoke.includes(`OpenExisting('${mutex}')`));
  assert.match(installer, /PrivilegesRequired=lowest/);
  assert.match(installer, /ArchitecturesAllowed=x64os/);
  assert.match(installer, /ArchitecturesAllowed=arm64/);
  assert.doesNotMatch(installer.split("[Code]")[1], /^\s*;/m);
  assert.match(installer, /CompareText\(GetPreviousData\('Directory'/);
  assert.match(installer, /MatchesPayload\(GetPreviousData\('PayloadId'/);
  for (const line of installer.match(/^Type: filesandordirs;.*$/gm)) {
    assert.equal(line, 'Type: filesandordirs; Name: "{app}\\payload"; Check: CanCleanPayload');
  }
});

test("native tests and installed x64 smoke gate exactly two setup artifacts", () => {
  const { steps, env } = workflow.jobs.build;
  assert.ok(workflow.on.pull_request.paths.includes("desktop/**"));
  assert.equal(env.PI_WEB_DESKTOP_TARBALL, "pi-web-desktop.tgz");
  const sync = steps.findIndex((s) => s.run?.includes("node desktop/ci-version.mjs"));
  const native = steps.findIndex((s) => s.run?.includes("cargo test --release --locked --target x86_64-pc-windows-msvc"));
  const verify = steps.findIndex((s) => s.run?.includes("packaging/windows/smoke.ps1"));
  assert.ok(sync >= 0 && native > sync && verify > native);
  const uploads = steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.equal(uploads.length, 2);
  for (const arch of ["x64", "arm64"]) {
    const compile = steps.findIndex((s) => s.run === `ARCH=${arch} bash packaging/windows/build-app.sh`);
    const upload = uploads.find((s) => s.with.name === `pi-web-desktop-windows-${arch}`);
    assert.ok(sync < compile && compile < verify && steps.indexOf(upload) > verify);
    assert.equal(upload.with.path, `packaging/windows/out/Pi-Web-Desktop-windows-${arch}-Setup.exe`);
  }
  assert.match(smoke, /\$port = \[int\]\$record\.port/);
  assert.match(smoke, /IsWindowVisible\(\$handle\)/);
  assert.match(smoke, /\$app\.CloseMainWindow\(\)[\s\S]*Wait-WindowVisibility \$app \$handle \$false[\s\S]*\$second\.WaitForExit[\s\S]*Wait-WindowVisibility \$app \$handle \$true/);
  assert.match(smoke, /\(Test-Launch\) -ne \$fallback/);
});

test("both installers check the running Inno compiler even if ISCC has no file version", () => {
  const setup = workflow.jobs.build.steps.find((step) => step.run?.includes("Find-Iscc"));
  assert.ok(setup);
  assert.doesNotMatch(setup.run + build, /FileVersionRaw/);
  assert.match(installer, /#if Ver < EncodeVer\(6, 3, 0, 0\)\s*#error /);
  assert.match(setup.run, /Get-Command ISCC\.exe/);
});
