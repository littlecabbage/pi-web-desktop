#!/bin/bash
# Both architectures share one runner. Only execute binaries native to the host.
set -euo pipefail
cd "$(dirname "$0")"
arch="${1:?expected arm64 or x64}"
case "$arch" in
  arm64) cpu=arm64; target=aarch64-apple-darwin ;;
  x64) cpu=x86_64; target=x86_64-apple-darwin ;;
  *) echo "Unknown architecture: $arch" >&2; exit 1 ;;
esac
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
ditto -x -k "../packaging/macos/out/Pi-WB-Menu-macos-$arch.zip" "$work/input"
source_app="$work/input/Pi WB Menu.app"
version="$(plutil -extract CFBundleShortVersionString raw "$source_app/Contents/Info.plist")"
node ci-version.mjs "$version"
export MACOSX_DEPLOYMENT_TARGET=13.5
rustup target add "$target"
bash build-macos.sh "$source_app" "$arch"

zip="out/Pi-Web-Desktop-macos-$arch.zip"
ditto -c -k --keepParent "out/Pi Web Desktop.app" "$zip"
ditto -x -k "$zip" "$work/check"
app="$work/check/Pi Web Desktop.app"
plist="$app/Contents/Info.plist"
codesign --verify --strict "$app"
[[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == io.github.littlecabbage.pi-wb-desktop ]]
[[ "$(plutil -extract CFBundleShortVersionString raw "$plist")" == "$version" ]]
[[ "$(plutil -extract CFBundleExecutable raw "$plist")" == pi-wb-desktop ]]
lipo "$app/Contents/MacOS/pi-wb-desktop" -verify_arch "$cpu"
lipo "$app/Contents/Resources/payload/node/bin/node" -verify_arch "$cpu"
if [[ "$(uname -m)" == "$cpu" ]]; then
  cargo test --manifest-path src-tauri/Cargo.toml --locked --release --target "$target"
  node smoke.mjs "$app"
fi
