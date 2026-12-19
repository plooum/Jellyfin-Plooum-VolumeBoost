#!/usr/bin/env bash
# Publishes a GitHub release with the plugin zip and the repository manifest.
# Jellyfin reads https://github.com/plooum/Jellyfin-Plooum-VolumeBoost/releases/latest/download/manifest.json,
# so the newest release is what servers are offered.
# Usage: scripts/release.sh <version a.b.c.d> "<changelog>"
set -euo pipefail
VERSION=$1 CHANGELOG=${2:?changelog needed}
REPO=plooum/Jellyfin-Plooum-VolumeBoost
TAG=v$VERSION
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=$ROOT/artifacts/release-$VERSION

[[ -z $(git -C "$ROOT" status --porcelain) ]] || { echo "commit your changes first" >&2; exit 1; }
dotnet test "$ROOT/Jellyfin.Plugin.VolumeBoost.slnx" >/dev/null
"$ROOT/scripts/package.sh" "$VERSION" "$OUT" "https://github.com/$REPO/releases/download/$TAG/plooum-volume-boost.zip" "$CHANGELOG"
gh release create "$TAG" --repo "$REPO" --target "$(git -C "$ROOT" rev-parse HEAD)" \
    --title "$VERSION" --notes "$CHANGELOG" "$OUT/plooum-volume-boost.zip" "$OUT/manifest.json"
