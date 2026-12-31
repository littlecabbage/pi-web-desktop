#!/bin/bash
# From the repo root: PI_WEB_DESKTOP_TARBALL=./pi-web-desktop.tgz bash apps/desktop/build-macos.sh
# Build just the standalone .app. apps/desktop/package-macos.sh also makes and tests a DMG.
set -euo pipefail
if [[ $# != 0 || "$(uname -sm)" != 'Darwin arm64' || "${ARCH:-arm64}" != arm64 ]]; then
  echo 'Run without arguments on an Apple Silicon Mac (arm64).' >&2
  exit 1
fi

desktop="$(cd "$(dirname "$0")" && pwd)"
repo="$(dirname "$(dirname "$desktop")")"
crate="$desktop/src-tauri"
config="$crate/tauri.conf.json"
name="$(plutil -extract productName raw "$config")"
identifier="$(plutil -extract identifier raw "$config")"
version="$(plutil -extract version raw "$repo/package.json")"
if [[ "$name" != 'Pi Web Desktop' || "$identifier" != io.github.littlecabbage.pi-web-desktop ||
      "$(plutil -extract name raw "$repo/package.json")" != @littlecabbage/pi-web-desktop ||
      ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ||
      "$(awk -F '"' '/^version = /{print $2; exit}' "$crate/Cargo.toml")" != "$version" ]]; then
  echo 'Check the package name, Tauri identity and matching package.json / Cargo.toml versions.' >&2
  exit 1
fi

out="$desktop/out"
mkdir -p "$out"
stage="$(mktemp -d "$out/build.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
app="$stage/$name.app"
contents="$app/Contents"
resources="$contents/Resources"
mkdir -p "$contents/MacOS" "$resources"
# Keep the caller's working directory for relative tarball and NODE_DIR paths.
bash "$repo/packaging/macos/build-payload.sh" "$stage" "$version"
mv "$stage/payload" "$resources/"
cp "$desktop/bootstrap.cjs" "$resources/"

# Don't advertise support for a macOS release older than either runtime.
node_min="$(otool -l "$resources/payload/node/bin/node" | awk '/LC_BUILD_VERSION/ { found = 1 } found && $1 == "minos" { print $2; found = 0 }')"
[[ -n "$node_min" ]] || { echo 'No minimum macOS in the Node binary' >&2; exit 1; }
MACOSX_DEPLOYMENT_TARGET="$(plutil -extract bundle.macOS.minimumSystemVersion raw "$config")"
export MACOSX_DEPLOYMENT_TARGET
min_macos="$(printf '%s\n' "$node_min" "$MACOSX_DEPLOYMENT_TARGET" | sort -V | tail -1)"

echo "==> Tauri ($name $version, macOS $min_macos or later)"
target=aarch64-apple-darwin
target_dir="${CARGO_TARGET_DIR:-$crate/target}"
cargo build --release --locked --bin pi-web-desktop --target "$target" --manifest-path "$crate/Cargo.toml" --target-dir "$target_dir"
cp "$target_dir/$target/release/pi-web-desktop" "$contents/MacOS/$name"
lipo "$contents/MacOS/$name" -verify_arch arm64

iconset="$stage/AppIcon.iconset"
mkdir "$iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$repo/public/icons/icon-512.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$repo/public/icons/icon-512.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$resources/AppIcon.icns"

cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$name</string>
  <key>CFBundleDisplayName</key><string>$name</string>
  <key>CFBundleExecutable</key><string>$name</string>
  <key>CFBundleIdentifier</key><string>$identifier</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>$min_macos</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
plutil -lint "$contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
if [[ -d "$out/$name.app" ]]; then mv "$out/$name.app" "$stage/previous.app"; fi
mv "$app" "$out/"
echo "$out/$name.app"
