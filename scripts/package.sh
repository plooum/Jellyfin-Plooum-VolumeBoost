#!/usr/bin/env bash
# Builds the plugin zip and the Jellyfin repository manifest that points at it.
# Usage: scripts/package.sh <version a.b.c.d> <output dir> <URL the zip will be served at> [changelog]
set -euo pipefail
VERSION=$1 OUT=$2 SOURCE_URL=$3 CHANGELOG=${4:-}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version must look like 1.2.3.4" >&2; exit 1; }

mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
BUILD=$(mktemp -d)
trap 'rm -rf "$BUILD"' EXIT
dotnet publish -c Release "$ROOT/Jellyfin.Plugin.VolumeBoost" -o "$BUILD" \
    -p:Version="$VERSION" -p:AssemblyVersion="$VERSION" -p:FileVersion="$VERSION" >/dev/null
rm -f "$OUT/plooum-volume-boost.zip"
(cd "$BUILD" && zip -q "$OUT/plooum-volume-boost.zip" Jellyfin.Plugin.VolumeBoost.dll)

python3 "$ROOT/scripts/make_manifest.py" "$VERSION" "$OUT/plooum-volume-boost.zip" "$SOURCE_URL" "$CHANGELOG" > "$OUT/manifest.json"
echo "$OUT/plooum-volume-boost.zip"
echo "$OUT/manifest.json"
