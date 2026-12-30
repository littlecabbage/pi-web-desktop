#!/usr/bin/env bash
# The checksum comes from Node.js on every run, including cache hits.
set -euo pipefail

version="$1"
file="node-v$version-$2"
dir="${NODE_ARCHIVE_DIR:-$3}"
url="https://nodejs.org/dist/v$version"
mkdir -p "$dir"
cd "$dir"

expected="$(curl -fsSL "$url/SHASUMS256.txt" | awk -v name="$file" '$2 == name { print $1 }')"
[[ -n "$expected" ]] || { echo "No checksum for $file" >&2; exit 1; }
if [[ ! -f "$file" ]]; then
  curl -fsSLo "$file" "$url/$file"
fi
if command -v sha256sum >/dev/null; then
  actual="$(sha256sum "$file")"
else
  actual="$(shasum -a 256 "$file")"
fi
[[ "${actual%% *}" == "$expected" ]] || { echo "$file: checksum mismatch" >&2; exit 1; }
printf '%s/%s\n' "$PWD" "$file"
