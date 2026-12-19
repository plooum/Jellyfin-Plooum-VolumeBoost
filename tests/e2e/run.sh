#!/usr/bin/env bash
# End-to-end check: a real Jellyfin in Docker with the plugin, a quiet test video,
# and Chromium boosting it. Usage: tests/e2e/run.sh [--user]
#   --user  run the container as the current user, as Jellyfin's Docker docs advise
#           (the web folder is then read-only for Jellyfin).
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(cd ../.. && pwd)
IMAGE=${JELLYFIN_IMAGE:-jellyfin/jellyfin:12.4}
PORT=${PORT:-18096}
NAME=jf-volume-boost-e2e
WORK=$PWD/work
USER_ARGS=()
[[ ${1:-} == --user ]] && USER_ARGS=(--user "$(id -u):$(id -g)")

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker volume rm -f "$NAME-config" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

dotnet build -c Release "$ROOT/Jellyfin.Plugin.VolumeBoost" -o "$WORK/build" >/dev/null
mkdir -p "$WORK/plugin" "$WORK/media"
cp "$WORK/build/Jellyfin.Plugin.VolumeBoost.dll" "$WORK/plugin/"
[[ -f $WORK/media/Quiet.webm ]] || ffmpeg -loglevel error -y \
    -f lavfi -i testsrc2=size=320x180:rate=25 -f lavfi -i "sine=frequency=440:sample_rate=48000" \
    -af volume=-26dB -t 120 -c:v libvpx -b:v 200k -c:a libopus "$WORK/media/Quiet.webm"

docker volume create "$NAME-config" >/dev/null
# Plugins load from /config/plugins/<name>_<version>/; copy it in with a helper container
# so the files belong to whoever runs Jellyfin.
docker run --rm "${USER_ARGS[@]}" -v "$NAME-config:/config" -v "$WORK/plugin:/src:ro" --entrypoint sh "$IMAGE" \
    -c 'mkdir -p /config/plugins/PlooumVolumeBoost_1.0.0.0 && cp /src/* /config/plugins/PlooumVolumeBoost_1.0.0.0/'
docker run -d --name "$NAME" "${USER_ARGS[@]}" -p "127.0.0.1:$PORT:8096" \
    -v "$NAME-config:/config" -v "$WORK/media:/media:ro" "$IMAGE" >/dev/null

[[ -d node_modules/playwright-core ]] || npm install --silent --no-audit --no-fund
BASE=http://127.0.0.1:$PORT node test.mjs
echo "--- plugin lines from the server log"
docker logs "$NAME" 2>&1 | grep -i "volume" | head -5 || true
