import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const desktopId = "io.github.littlecabbage.pi-wb-desktop";
const menuId = "io.github.littlecabbage.pi-wb-menu";
const packageName = "@littlecabbage/pi-wb-desktop";
const menu = read("packaging/macos/build-app.sh");
const windows = read("packaging/windows/build-app.sh");
const swift = read("packaging/macos/launcher/main.swift");
const tray = read("packaging/windows/launcher/Program.cs");
const support = read("packaging/windows/launcher/Support.cs");

test("macOS bundles have separate identities and Tauri reuses only the matching Menu payload", () => {
  const config = JSON.parse(read("desktop/src-tauri/tauri.conf.json"));
  const build = read("desktop/build-macos.sh");
  const archive = read("desktop/package-macos.sh");
  assert.equal(config.identifier, desktopId);
  assert.equal(config.productName, "Pi Web Desktop");
  assert.ok(menu.includes(`<key>CFBundleIdentifier</key><string>${menuId}</string>`));
  assert.ok(build.includes(`== ${menuId} ]]`));
  assert.ok(archive.includes(`== ${desktopId} ]]`));
  assert.ok(archive.includes("Pi-Web-Desktop-macos-$arch.zip"));
  assert.ok(menu.includes("Pi-WB-Menu-macos-$arch.zip"));
  assert.ok(archive.includes("packaging/macos/out/Pi-WB-Menu-macos-$arch.zip"));
  assert.ok(swift.includes('let appName = "Pi WB Menu"'));
  assert.ok(swift.includes("Contents/MacOS/PiWBMenu"));
  assert.ok(menu.includes("<key>CFBundleExecutable</key><string>PiWBMenu</string>"));
  for (const source of [swift, read("desktop/src-tauri/src/server.rs"), read("desktop/smoke.mjs")]) {
    assert.ok(source.includes(`app/node_modules/${packageName}/bin/pi-web.js`));
  }
  const login = read("packaging/macos/launcher/login-item.swift");
  assert.ok(login.includes('"PI_WB_KEEP_LOGIN_ITEM"'));
  assert.doesNotMatch(login, /PI_WEB_KEEP_LOGIN_ITEM/);
  assert.ok(login.includes("requested == id"));
});

test("Windows keeps existing data, login and singleton identifiers after the product rename", () => {
  assert.ok(windows.includes("Pi Web Desktop.exe"));
  assert.ok(windows.includes("Pi-Web-Desktop-windows-$arch.zip"));
  assert.ok(read("packaging/windows/launcher/PiWeb.csproj").includes("<AssemblyName>Pi Web Desktop</AssemblyName>"));
  assert.ok(read("packaging/windows/launcher/app.manifest").includes(`name="${desktopId}"`));
  assert.ok(tray.includes('AppName = "Pi Web Desktop"'));
  assert.ok(tray.includes(`@"Local\\${desktopId}"`));
  assert.ok(support.includes('StorageName = "Pi WB Desktop"'));
  assert.ok(support.includes('@"Software\\" + StorageName'));
  assert.ok(support.includes("LocalApplicationData), StorageName"));
  assert.ok(support.includes("key.SetValue(Settings.StorageName, Command)"));
  assert.ok(support.includes("key.GetValue(Settings.StorageName)"));
  assert.doesNotMatch(tray + support, /agegr|littlecabbage\/pi-web\/releases/);
});

test("native launchers check their own release asset", () => {
  const updater = read("packaging/macos/launcher/updater.swift");
  for (const source of [updater, support]) {
    assert.match(source, /"PI_WB_UPDATE_URL"[^;]+\?\? [^;]+"PI_WEB_UPDATE_URL"/);
    assert.ok(source.includes("https://api.github.com/repos/littlecabbage/pi-web-desktop/releases/latest"));
  }
  assert.ok(updater.includes('"Pi-WB-Menu-macos-\\(appArch).zip"'));
  assert.ok(support.includes('"Pi-Web-Desktop-windows-" + Arch + ".zip"'));
});

test("Menu and tray always bind loopback and ignore legacy remote access settings", () => {
  assert.doesNotMatch(swift + tray + support, /RemoteAccess|remote-access-password|PasswordDialog|0\.0\.0\.0/);
  for (const source of [swift, tray]) {
    for (const name of ["PI_WEB_PASSWORD", "PI_WEB_HOSTNAME", "PI_WB_PASSWORD"]) {
      assert.ok(source.includes(`removeValue(forKey: "${name}")`) || source.includes(`Remove("${name}")`), name);
    }
    assert.ok(source.includes('["PI_WB_HOSTNAME"] = "127.0.0.1"'));
    assert.doesNotMatch(source, /\["PI_W(?:B|EB)_PASSWORD"\]|PI_W(?:B|EB)_ALLOWED_HOSTS/);
  }
});

// Exercise only the package selection in each script, without downloading Node,
// installing dependencies, creating bundles or touching the machine's settings.
test("packaging prefers WB variables, falls back to WEB and refuses a different npm package", {
  skip: process.platform === "win32",
}, () => {
  for (const script of [menu, windows]) {
    const version = script.match(/^version=.*$/m)[0];
    const select = script.match(/^tarball=[\s\S]*?^fi$/m)[0];
    const run = (env) => spawnSync("bash", ["--norc", "-c", `
      set -euo pipefail
      tar() { printf '{"name":"%s","version":"0.26.2"}' "$fixture"; }
      ${version}
      ${select}
      printf '%s %s' "$version" "\${spec##*/}"
    `], { encoding: "utf8", env: { PATH: process.env.PATH, package_name: packageName, fixture: packageName, ...env } });
    const legacy = { PI_WEB_VERSION: "0.26.1" };
    const both = { ...legacy, PI_WB_VERSION: "0.26.3" };
    assert.equal(run(legacy).stdout, "0.26.1 pi-wb-desktop@0.26.1");
    assert.equal(run(both).stdout, "0.26.3 pi-wb-desktop@0.26.3");
    const old = { ...both, PI_WEB_TARBALL: "legacy name.tgz" };
    assert.equal(run(old).stdout, "0.26.2 legacy name.tgz");
    const current = { ...old, PI_WB_TARBALL: "pi-wb-desktop.tgz" };
    assert.equal(run(current).stdout, "0.26.2 pi-wb-desktop.tgz");
    assert.match(run({ ...current, fixture: "other-app" }).stderr, /Expected tarball for/);
  }
});
