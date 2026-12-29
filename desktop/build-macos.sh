#!/bin/bash
# Reuse the tested release payload, never the Swift launcher. Pass the path
# produced by packaging/macos/build-app.sh or an extracted release app.
set -euo pipefail
cd "$(dirname "$0")"
source_app="/Applications/Pi WB Menu.app"
if [[ $# -gt 0 ]]; then source_app="$1"; fi
source_contents="$source_app/Contents"
payload="$source_contents/Resources/payload"
version="$(awk -F '"' '/^version = /{print $2; exit}' src-tauri/Cargo.toml)"
name="$(plutil -extract productName raw src-tauri/tauri.conf.json)"
identifier="$(plutil -extract identifier raw src-tauri/tauri.conf.json)"
package="$payload/app/node_modules/@littlecabbage/pi-wb-desktop"
codesign --verify --strict "$source_app"
[[ "$(plutil -extract CFBundleIdentifier raw "$source_contents/Info.plist")" == io.github.littlecabbage.pi-wb-menu ]]
[[ "$(plutil -extract name raw "$package/package.json")" == @littlecabbage/pi-wb-desktop ]]
if [[ "$(plutil -extract version raw "$package/package.json")" != "$version" ]]; then
  echo "Expected Pi Web Desktop $version. Check the source .app and Cargo.toml." >&2
  exit 1
fi
test -s "$package/.next/BUILD_ID"
test -x "$payload/node/bin/node"
case "${2:-$(uname -m)}" in
  arm64) cpu=arm64; target=aarch64-apple-darwin ;;
  x64|x86_64) cpu=x86_64; target=x86_64-apple-darwin ;;
  *) echo "Expected arm64 or x64" >&2; exit 1 ;;
esac
lipo "$payload/node/bin/node" -verify_arch "$cpu"
export MACOSX_DEPLOYMENT_TARGET=13.5
cargo build --release --locked --target "$target" --manifest-path src-tauri/Cargo.toml
mkdir -p out
stage="$(mktemp -d "$PWD/out/build.XXXXXX")"
app="$stage/$name.app"
contents="$app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
cp "src-tauri/target/$target/release/pi-wb-desktop" "$contents/MacOS/"
cp bootstrap.cjs "$source_contents/Resources/AppIcon.icns" "$contents/Resources/"
cp -cR "$payload" "$contents/Resources/payload" || ditto "$payload" "$contents/Resources/payload"
plist="$contents/Info.plist"
cp "$source_contents/Info.plist" "$plist"
plutil -remove LSUIElement "$plist"
plutil -replace CFBundleExecutable -string pi-wb-desktop "$plist"
plutil -replace CFBundleIdentifier -string "$identifier" "$plist"
plutil -replace CFBundleName -string "$name" "$plist"
plutil -replace CFBundleDisplayName -string "$name" "$plist"
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$version" "$plist"
plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$plist"
plutil -lint "$plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
if [[ -d "out/$name.app" ]]; then mv "out/$name.app" "$stage/previous.app"; fi
mv "$app" out/
rm -rf "$stage"
echo "$PWD/out/$name.app"
