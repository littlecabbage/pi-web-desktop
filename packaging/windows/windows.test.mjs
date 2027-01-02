import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { load } from "js-yaml";
import { checkPe, payloadId } from "./check-stage.mjs";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const build = read("build-app.sh");
const installer = read("installer.iss");
const smoke = read("smoke.ps1");
const workflow = load(read("../../.github/workflows/windows-app.yml"));

function mockPe(machine, subsystem = 2) {
  const pe = Buffer.alloc(512);
  pe.write("MZ");
  pe.writeUInt32LE(128, 0x3c);
  pe.write("PE", 128);
  pe.writeUInt16LE(machine, 132);
  pe.writeUInt16LE(subsystem, 128 + 24 + 68);
  return pe;
}

test("both targets require matching PE machines and a GUI, not console, desktop executable", () => {
  for (const [arch, machine] of [["x64", 0x8664], ["arm64", 0xaa64]]) {
    const cli = mockPe(machine, 3);
    checkPe(cli, arch, "node.exe");
    assert.throws(() => checkPe(cli, arch, "desktop", true), /GUI/);
    checkPe(mockPe(machine), arch, "desktop", true);
    assert.throws(() => checkPe(cli, arch === "x64" ? "arm64" : "x64", "desktop"), /expected/);
    const id = payloadId("1.2.3", arch);
    assert.match(id, /^1\.2\.3-(x64|arm64)-[a-f0-9]{24}$/);
    assert.notEqual(id, payloadId("1.2.3", arch));
  }
});

test("portable verification preserves the stage ID and rejects incomplete or mixed builds", (t) => {
  const stage = mkdtempSync(join(tmpdir(), "Pi 中文 "));
  t.after(() => rmSync(stage, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("check-stage.mjs", import.meta.url));
  const check = (...args) => spawnSync(process.execPath, [script, stage, "arm64", "1.2.3", ...args], { encoding: "utf8" });
  function put(path, content = "fixture") {
    const file = join(stage, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    return file;
  }

  const mods = "payload/app/node_modules";
  const name = "@littlecabbage/pi-web-desktop";
  const app = `${mods}/${name}`;
  put(`${app}/package.json`, JSON.stringify({ name, version: "1.2.3", bin: { "pi-web-desktop": "bin/pi-web.js" } }));
  for (const path of ["bootstrap.cjs", "payload/exit-with-app.cjs", `${app}/bin/pi-web.js`, `${app}/apps/cli/dist/main.mjs`,
    `${app}/apps/web/dist/index.html`]) put(path);
  const serverEntry = put(`${app}/apps/server/dist/server.mjs`);
  const pe = mockPe(0xaa64);
  for (const path of ["Pi Web Desktop.exe", "payload/node/node.exe", `${mods}/node-pty/prebuilds/win32-arm64/conpty.node`,
    `${mods}/@earendil-works/pi-tui/native/win32/prebuilds/win32-arm64/win32-platform.node`]) put(path, pe);

  const prepared = check();
  assert.equal(prepared.status, 0, prepared.stderr);
  const marker = join(stage, "payload/payload-id");
  const id = readFileSync(marker, "utf8");
  const verified = check("--portable");
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(readFileSync(marker, "utf8"), id);
  writeFileSync(marker, payloadId("1.2.3", "x64"));
  assert.match(check("--portable").stderr, /Invalid portable payload-id/);
  writeFileSync(marker, id);
  const extra = put("MicrosoftEdgeWebView2Setup.exe");
  assert.match(check("--portable").stderr, /MicrosoftEdgeWebView2Setup/);
  rmSync(extra);
  put("payload/node/node.exe", mockPe(0x8664));
  assert.match(check("--portable").stderr, /expected arm64/);
  put("payload/node/node.exe", pe);
  rmSync(serverEntry);
  assert.match(check("--portable").stderr, /server\.mjs/);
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

test("setup requires elevation and installs for all users in 64-bit Program Files", () => {
  assert.match(installer, /^PrivilegesRequired=admin$/m);
  assert.match(installer, /^DefaultDirName=\{commonpf64\}\\Pi Web Desktop$/m);
  assert.match(installer, /^Name: "\{commonprograms\}\\Pi Web Desktop"/m);
  assert.match(installer, /^Name: "\{commondesktop\}\\Pi Web Desktop"/m);
  assert.doesNotMatch(installer, /HasWebView2\(HKCU/);
});

test("setup shares the single-instance mutex and limits recursive cleanup to owned payloads", () => {
  const mutex = "io.github.littlecabbage.pi-web-desktop-sim";
  assert.ok(installer.includes(`AppMutex=${mutex}`) && smoke.includes(`OpenExisting('${mutex}')`));
  assert.match(installer, /ArchitecturesAllowed=x64os/);
  assert.match(installer, /ArchitecturesAllowed=arm64/);
  assert.doesNotMatch(installer.split("[Code]")[1], /^\s*;/m);
  assert.match(installer, /CompareText\(GetPreviousData\('Directory'/);
  assert.match(installer, /MatchesPayload\(GetPreviousData\('PayloadId'/);
  for (const line of installer.match(/^Type: filesandordirs;.*$/gm)) {
    assert.equal(line, 'Type: filesandordirs; Name: "{app}\\payload"; Check: CanCleanPayload');
  }
});

test("Windows shutdown tracks surviving descendants without adopting reused process IDs", (t) => {
  const shell = process.platform === "win32" ? "powershell.exe" : "pwsh";
  const result = spawnSync(shell, ["-NoProfile", "-NonInteractive", "-Command", `
    $ErrorActionPreference = 'Stop'
    . ./process-tree.ps1
    function Row([uint32]$id, [uint32]$parent, [int]$start) {
      [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; CreationDate = [datetime]::new(2026, 1, 1).AddSeconds($start) }
    }
    $before = @(
      Row 12 11 12  # Server listed before its launcher
      Row 10 1 10   # Desktop
      Row 11 10 11  # Launcher
      Row 13 10 11  # WebView2
      Row 14 13 11  # Renderer created in the same clock tick
      Row 20 10 2   # Old parent had the desktop PID
      Row 21 20 15  # New child of that unrelated process
      Row 22 11 10  # Older than its apparent parent, but not the desktop
    )
    $tree = Get-DesktopProcessTree $before 10
    $after = @(
      Row 11 1 20   # A different process reused the launcher's ID
      Row 12 11 12  # Original server survived the launcher
      Row 14 13 11  # Original renderer survived WebView2
      Row 21 20 15
    )
    [pscustomobject]@{
      tracked = @($tree.Keys | Sort-Object)
      survivors = @(Get-DesktopSurvivors $tree $after | ForEach-Object { $_.ProcessId })
      replaced = @(Get-DesktopSurvivors $tree $after[0]).Count
      exited = @(Get-DesktopSurvivors $tree $null).Count
    } | ConvertTo-Json -Compress
  `], { cwd: dirname(fileURLToPath(import.meta.url)), encoding: "utf8" });
  if (result.error?.code === "ENOENT" && process.platform !== "win32") return t.skip("PowerShell unavailable");
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    tracked: [10, 11, 12, 13, 14], survivors: [12, 14], replaced: 0, exited: 0,
  });
});

test("native and smoke tests gate one installer and portable ZIP per architecture", () => {
  const { steps, env } = workflow.jobs.build;
  assert.ok(workflow.on.pull_request.paths.includes("apps/desktop/**"));
  assert.equal(env.PI_WEB_DESKTOP_TARBALL, "pi-web-desktop.tgz");
  const sync = steps.findIndex((s) => s.run?.includes("node apps/desktop/ci-version.mjs"));
  const native = steps.findIndex((s) => s.run?.includes("cargo test --release --locked --target x86_64-pc-windows-msvc"));
  const verify = steps.findIndex((s) => s.run?.includes("packaging/windows/smoke.ps1"));
  assert.ok(sync >= 0 && native > sync && verify > native);
  const uploads = steps.filter((s) => s.uses?.startsWith("actions/upload-artifact@"));
  assert.equal(uploads.length, 2);
  for (const arch of ["x64", "arm64"]) {
    const compile = steps.findIndex((s) => s.run === `ARCH=${arch} bash packaging/windows/build-app.sh`);
    const upload = uploads.find((s) => s.with.name === `pi-web-desktop-windows-${arch}`);
    assert.ok(sync < compile && compile < verify && steps.indexOf(upload) > verify);
    const prefix = `packaging/windows/out/Pi-Web-Desktop-windows-${arch}`;
    assert.deepEqual(upload.with.path.trim().split("\n"), [`${prefix}-Setup.exe`, `${prefix}-Portable.zip`]);
    assert.equal(upload.with["if-no-files-found"], "error");
  }
  assert.match(build, /check-stage\.mjs[\s\S]*tar\.exe -a -cf "\.\.\/\$portable" "Pi Web Desktop\.exe" bootstrap\.cjs payload\s*\)[\s\S]*MicrosoftEdgeWebView2Setup\.exe/);
  assert.match(smoke, /ExtractToDirectory[\s\S]*--portable[\s\S]*if \(\$arch -eq \$nativeArch\)[\s\S]*Test-Launch -Executable .* -CheckSingleton[\s\S]*Assert-NotInstalled[\s\S]*\nInstall-App/);
  assert.ok(installer.includes("apps\\desktop\\src-tauri\\icons\\icon.ico"));
  assert.match(smoke, /\$record\.serverPid/);
  assert.match(smoke, /apps\\server\\dist\\server\.mjs/);
  assert.match(smoke, /apps\\web\\dist\\index\.html/);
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
