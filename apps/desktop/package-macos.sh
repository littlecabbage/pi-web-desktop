#!/bin/bash
# PI_WEB_DESKTOP_TARBALL=./pi-web-desktop.tgz bash apps/desktop/package-macos.sh
# The same build, mount and smoke gate runs locally and on the macOS runner.
set -euo pipefail

desktop="$(cd "$(dirname "$0")" && pwd)"
bash "$desktop/build-macos.sh" "$@"
crate="$desktop/src-tauri"
MACOSX_DEPLOYMENT_TARGET="$(plutil -extract bundle.macOS.minimumSystemVersion raw "$crate/tauri.conf.json")"
export MACOSX_DEPLOYMENT_TARGET
cargo test --release --locked --target aarch64-apple-darwin --manifest-path "$crate/Cargo.toml" --target-dir "${CARGO_TARGET_DIR:-$crate/target}"

name='Pi Web Desktop'
out="$desktop/out"
work="$(mktemp -d "$out/dmg.XXXXXX")"
image="$work/Pi-Web-Desktop-macos-arm64.dmg"
volume="$work/volume"
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then
    # A failed smoke or a busy first detach must not leave the image mounted.
    hdiutil detach "$volume" || hdiutil detach -force "$volume"
  fi
  rm -rf "$work"
}
trap cleanup EXIT

# Stage exactly the app and the drag-to-install shortcut, not the entire out/.
mkdir "$work/root" "$volume"
ditto "$out/$name.app" "$work/root/$name.app"
ln -s /Applications "$work/root/Applications"
hdiutil create -volname "$name" -srcfolder "$work/root" -fs HFS+ -format UDZO "$image"
hdiutil verify "$image"
hdiutil attach -readonly -nobrowse -mountpoint "$volume" "$image"
mounted=true

# Check the actual read-only image, including the app's sealed resources.
[[ "$(readlink "$volume/Applications")" == /Applications ]]
app="$volume/$name.app"
contents="$app/Contents"
plist="$contents/Info.plist"
payload="$contents/Resources/payload"
package="$payload/app/node_modules/@littlecabbage/pi-web-desktop"
version="$(plutil -extract version raw "$desktop/../../package.json")"
codesign --verify --strict "$app"
[[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == io.github.littlecabbage.pi-web-desktop ]]
for key in CFBundleName CFBundleDisplayName CFBundleExecutable; do
  [[ "$(plutil -extract "$key" raw "$plist")" == "$name" ]]
done
[[ "$(plutil -extract CFBundleShortVersionString raw "$plist")" == "$version" ]]
[[ "$(plutil -extract CFBundleVersion raw "$plist")" == "$version" ]]
[[ "$(plutil -extract version raw "$package/package.json")" == "$version" ]]
[[ "$(<"$payload/payload-id")" == "${version}-arm64-"* ]]
test -s "$package/apps/cli/dist/main.mjs"
test -s "$package/apps/server/dist/server.mjs"
test -s "$package/apps/web/dist/index.html"
test -s "$package/bin/pi-web.js"
test -s "$contents/Resources/bootstrap.cjs"
test -s "$payload/exit-with-app.cjs"
lipo "$contents/MacOS/$name" -verify_arch arm64
lipo "$payload/node/bin/node" -verify_arch arm64
codesign --verify --strict "$payload/node/bin/node"
node "$desktop/smoke.mjs" "$app"

hdiutil detach "$volume"
mounted=false
mv "$image" "$out/"
echo "$out/${image##*/}"
