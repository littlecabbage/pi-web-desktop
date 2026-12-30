#!/bin/bash
# Build the Tauri runtime in a fresh staging directory owned by desktop/build-macos.sh.
# PI_WEB_DESKTOP_TARBALL selects an npm pack output (always set in CI). Otherwise
# install PI_WEB_DESKTOP_VERSION from npm. Both must match the desktop version.
# NODE_DIR can supply an official Node installation instead of a download.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="${1:?expected a staging directory}"
expected="${2:?expected the desktop version}"
payload="$work/payload"
package_name="@littlecabbage/pi-web-desktop"
version="${PI_WEB_DESKTOP_VERSION:-${PI_WEB_VERSION:-$expected}}"
tarball="${PI_WEB_DESKTOP_TARBALL:-${PI_WEB_TARBALL:-}}"
if [[ -n "$tarball" ]]; then
  [[ -f "$tarball" ]] || { echo "Missing tarball: $tarball" >&2; exit 1; }
  spec="$tarball"
  if [[ "$spec" != /* ]]; then spec="$PWD/$spec"; fi
  version="$(tar -xOzf "$spec" package/package.json | node -p '
    const pkg = JSON.parse(require("fs").readFileSync(0));
    if (pkg.name !== process.argv[1] || pkg.bin?.["pi-web-desktop"] !== "bin/pi-web.js") {
      throw new Error("Expected tarball for " + process.argv[1]);
    }
    pkg.version
  ' "$package_name")"
else
  spec="$package_name@$version"
fi
if [[ "$version" != "$expected" ]]; then
  echo "Expected $package_name@$expected, got $version" >&2
  exit 1
fi

mkdir "$payload"
mkdir -p "$payload/node/bin" "$payload/node/lib/node_modules" "$payload/app"
echo "==> Node.js"
if [[ -n "${NODE_DIR:-}" ]]; then
  node_src="$NODE_DIR"
else
  node_version="${NODE_VERSION:-$(tr -d '[:space:]' < "$here/../node-version")}"
  name="node-v$node_version-darwin-arm64"
  curl -fsSLo "$work/$name.tar.gz" "https://nodejs.org/dist/v$node_version/$name.tar.gz"
  curl -fsSLo "$work/SHASUMS256.txt" "https://nodejs.org/dist/v$node_version/SHASUMS256.txt"
  (cd "$work" && awk -v archive="$name.tar.gz" '$2 == archive' SHASUMS256.txt | shasum -a 256 -c -)
  tar -xzf "$work/$name.tar.gz" -C "$work"
  node_src="$work/$name"
fi
# The official .pkg may supply a universal binary. Ship only its arm64 slice.
node_bin="$payload/node/bin/node"
if [[ "$(lipo -archs "$node_src/bin/node")" == *" "* ]]; then
  lipo "$node_src/bin/node" -thin arm64 -output "$node_bin"
else
  cp "$node_src/bin/node" "$node_bin"
fi
lipo "$node_bin" -verify_arch arm64
# Keep npm and npx for pi and stdio MCP, never other global packages in NODE_DIR.
cp -RH "$node_src/lib/node_modules/npm" "$payload/node/lib/node_modules/"
for cli in npm npx; do
  ln -s "../lib/node_modules/npm/bin/$cli-cli.js" "$payload/node/bin/$cli"
  test -x "$payload/node/bin/$cli"
done

echo "==> $package_name@$version"
echo '{"private":true}' > "$payload/app/package.json"
npm install --prefix "$payload/app" --omit=dev --no-audit --no-fund --no-package-lock \
  --os=darwin --cpu=arm64 "$spec"
rm -f "$payload/app/package.json"
mods="$payload/app/node_modules"
package="$mods/$package_name"
[[ "$(plutil -extract name raw "$package/package.json")" == "$package_name" ]]
[[ "$(plutil -extract version raw "$package/package.json")" == "$version" ]]
[[ "$(plutil -extract bin.pi-web-desktop raw "$package/package.json")" == bin/pi-web.js ]]
test -s "$package/bin/pi-web.js"
test -s "$package/.next/BUILD_ID"
chmod +x "$mods/node-pty/prebuilds/darwin-arm64/spawn-helper"

echo "==> Prune"
before="$(du -sk "$payload" | cut -f1)"
node --disable-warning=ExperimentalWarning "$here/../slim-next.mjs" "$mods"
find "$mods/node-pty/prebuilds" -mindepth 1 -maxdepth 1 ! -name darwin-arm64 -exec rm -rf {} +
find "$mods/@earendil-works/pi-tui/native" -path "*/prebuilds/*" -mindepth 3 -maxdepth 3 ! -name darwin-arm64 -exec rm -rf {} +
rm -rf "$mods/next/dist/docs"
find "$payload" -name "*.map" -type f -delete
# Preserve pi's own docs and examples (the SDK points the model at them) and
# licenses everywhere. A loose HISTORY* took caniuse-lite's features/history.js.
find "$payload" \( -path "*/node_modules/@earendil-works" -o -path "*/node_modules/$package_name" \) -prune -o \
  -type f \( -name "*.d.ts" -o -name "*.d.mts" -o -name "*.d.cts" \
    -o -iname "README" -o -iname "README.md" -o -iname "README.markdown" -o -iname "README.txt" \
    -o -iname "CHANGELOG" -o -iname "CHANGELOG.md" -o -iname "CHANGELOG.markdown" -o -iname "CHANGELOG.txt" \
    -o -iname "HISTORY.md" \) \
  -print0 | xargs -0 rm -f
rm -rf "$payload/node/lib/node_modules/npm/docs" "$payload/node/lib/node_modules/npm/man"
after="$(du -sk "$payload" | cut -f1)"
echo "    $((before / 1024)) MB -> $((after / 1024)) MB"

cp "$here/../exit-with-app.cjs" "$payload/"
echo "${version}-arm64-$(date -u +%Y%m%d%H%M%S)" > "$payload/payload-id"

# Keep valid signatures (including Node's Developer ID). Sign any unsigned
# Mach-O before the outer app seals the payload as read-only resources.
find "$payload" -name '._*' -type f -delete
while IFS= read -r -d '' file; do
  file -b "$file" | grep -q 'Mach-O' || continue
  lipo "$file" -verify_arch arm64
  if ! codesign --verify --strict "$file" 2>/dev/null; then
    codesign --force --sign - "$file"
    codesign --verify --strict "$file"
  fi
done < <(find "$payload" -type f \( -perm -u+x -o -name '*.node' -o -name '*.dylib' \) -print0)
"$node_bin" -v
