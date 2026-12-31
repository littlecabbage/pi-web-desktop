#!/usr/bin/env bash
# Build the portable app and machine-wide Tauri installer in Git Bash on Windows. Requires Node,
# npm, the matching Rust/MSVC target and Inno Setup 6.3+ (ISCC.exe on PATH).
#
# ARCH                    x64 (default) or arm64
# PI_WEB_DESKTOP_TARBALL  bundle this `npm pack` tarball (CI: this run's build)
# PI_WEB_DESKTOP_VERSION  else this npm version (default: package.json)
# PI_WEB_TARBALL and PI_WEB_VERSION are accepted as fallbacks.
# NODE_VERSION            defaults to the shared packaging/node-version
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
arch="${ARCH:-x64}"
case "$arch" in
  x64) target=x86_64-pc-windows-msvc ;;
  arm64) target=aarch64-pc-windows-msvc ;;
  *) echo "ARCH must be x64 or arm64" >&2; exit 1 ;;
esac
version="${PI_WEB_DESKTOP_VERSION:-${PI_WEB_VERSION:-$(cd "$repo" && node -p "require('./package.json').version")}}"
node_version="${NODE_VERSION:-$(tr -d '[:space:]' < "$here/../node-version")}"
package_name="@littlecabbage/pi-web-desktop"
tarball="${PI_WEB_DESKTOP_TARBALL:-${PI_WEB_TARBALL:-}}"
if [[ -n "$tarball" ]]; then
  spec="$(cd "$(dirname "$tarball")" && pwd)/$(basename "$tarball")"
  version="$(tar -xOzf "$spec" package/package.json | node -p '
    const pkg = JSON.parse(require("fs").readFileSync(0));
    if (pkg.name !== process.argv[1]) throw new Error("Expected tarball for " + process.argv[1]);
    pkg.version
  ' "$package_name")"
else
  spec="$package_name@$version"
fi
crate="$repo/desktop/src-tauri"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || "$version" != "$(awk -F '"' '/^version = /{print $2; exit}' "$crate/Cargo.toml")" ]]; then
  echo "Expected a numeric release matching desktop/src-tauri/Cargo.toml, got $version" >&2
  exit 1
fi

# Keep the staging path short: npm's tree is several directories deep.
out="$here/out"
work="$out/$arch"
payload="$work/payload"

rm -rf "$work"
mkdir -p "$payload/app"

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
unzip_to() {
  if command -v unzip >/dev/null; then unzip -q "$1" -d "$2"
  else /c/Windows/System32/tar.exe -xf "$1" -C "$2"; fi
}

echo "==> Node.js $node_version"
name="node-v$node_version-win-$arch"
curl -fsSLo "$work/$name.zip" "https://nodejs.org/dist/v$node_version/$name.zip"
curl -fsSLo "$work/SHASUMS256.txt" "https://nodejs.org/dist/v$node_version/SHASUMS256.txt"
expected="$(grep " $name.zip\$" "$work/SHASUMS256.txt" | cut -d' ' -f1)"
[[ -n "$expected" && "$(sha256 "$work/$name.zip")" == "$expected" ]] || { echo "$name.zip: checksum mismatch" >&2; exit 1; }
echo "    $name.zip: OK"
unzip_to "$work/$name.zip" "$work"
mv "$work/$name" "$payload/node"
# npm and npx stay (pi installs packages with them, stdio MCP servers start
# through npx, lib/node-cli.ts finds them next to node.exe); corepack goes.
rm -rf "$payload/node/node_modules/corepack" "$payload/node"/corepack*

echo "==> $package_name@$version"
echo '{"private":true}' > "$payload/app/package.json"
# Use the shipped prebuilds. Running node-pty's postinstall on the x64
# host would copy x64 console binaries even for the arm64 installer.
npm install --prefix "$payload/app" --omit=dev --ignore-scripts --no-audit --no-fund --no-package-lock \
  --os=win32 --cpu="$arch" "$spec"
rm -f "$payload/app/package.json"

echo "==> Prune"
mods="$payload/app/node_modules"
before="$(du -sk "$payload" | cut -f1)"
# What only next build and next dev use: SWC, image optimization, dev and
# experimental React runtimes.
node --disable-warning=ExperimentalWarning "$here/../slim-next.mjs" "$mods"
find "$mods/node-pty/prebuilds" -mindepth 1 -maxdepth 1 ! -name "win32-$arch" -exec rm -rf {} +
find "$mods/@earendil-works/pi-tui/native" -path "*/prebuilds/*" -mindepth 3 -maxdepth 3 ! -name "win32-$arch" -exec rm -rf {} +
rm -rf "$mods/next/dist/docs"
find "$payload" \( -name "*.map" -o -name "._*" \) -type f -delete
# Type declarations and READMEs nothing reads at run time, by exact name
# (a loose HISTORY* took caniuse-lite's features/history.js) (about a third of
# the files: fewer to install and remove). Keep the app and pi's own docs
# and examples (getReadmePath, getDocsPath). Licenses stay everywhere.
find "$payload" \( -path "*/node_modules/@earendil-works" -o -path "*/node_modules/$package_name" \) -prune -o \
  -type f \( -name "*.d.ts" -o -name "*.d.mts" -o -name "*.d.cts" \
    -o -iname "README" -o -iname "README.md" -o -iname "README.markdown" -o -iname "README.txt" \
    -o -iname "CHANGELOG" -o -iname "CHANGELOG.md" -o -iname "CHANGELOG.markdown" -o -iname "CHANGELOG.txt" \
    -o -iname "HISTORY.md" \) \
  -print0 | xargs -0 rm -f
rm -rf "$payload/node/node_modules/npm/docs" "$payload/node/node_modules/npm/man"
after="$(du -sk "$payload" | cut -f1)"
echo "    $((before / 1024)) MB -> $((after / 1024)) MB"

cp "$here/../exit-with-app.cjs" "$payload/"
cp "$repo/desktop/bootstrap.cjs" "$work/"

echo "==> Tauri ($target)"
(
  cd "$crate"
  cargo build --locked --release --target "$target"
  cp "target/$target/release/pi-web-desktop.exe" "$work/Pi Web Desktop.exe"
)
longest="$(node "$here/check-stage.mjs" "$work" "$arch" "$version")"
[[ "$longest" =~ ^[0-9]+$ ]] || exit 1

echo "==> Portable ZIP"
portable="Pi-Web-Desktop-windows-$arch-Portable.zip"
(
  cd "$work"
  # Windows bsdtar recurses into hidden files, including the app's .next tree.
  /c/Windows/System32/tar.exe -a -cf "../$portable" "Pi Web Desktop.exe" bootstrap.cjs payload
)
test -s "$out/$portable"

echo "==> Microsoft WebView2 Evergreen Bootstrapper"
(
  cd "$work"
  curl -fsSL --proto '=https' -o MicrosoftEdgeWebView2Setup.exe 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'
  powershell.exe -NoProfile -NonInteractive -Command '
    $signature = Get-AuthenticodeSignature -LiteralPath .\MicrosoftEdgeWebView2Setup.exe
    if ($signature.Status -ne "Valid" -or $signature.SignerCertificate.Subject -notmatch "^CN=Microsoft Corporation,") {
      throw "Invalid Microsoft WebView2 bootstrapper signature"
    }'
)

echo "==> Inno Setup"
cd "$here"
# Pass native ISCC switches literally, not as paths rooted in Git Bash.
MSYS2_ARG_CONV_EXCL='*' ISCC.exe /Qp "/DArch=$arch" "/DAppVersion=$version" \
  "/DLongestPath=$longest" "/DPayloadId=$(<"$payload/payload-id")" installer.iss
setup="$out/Pi-Web-Desktop-windows-$arch-Setup.exe"
test -s "$setup"
rm -rf "$work"
echo "    $setup"
echo "    $out/$portable"
