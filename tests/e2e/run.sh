#!/usr/bin/env bash
# End-to-end check: a real Jellyfin in Docker with the plugin, a quiet test video,
# and Chromium boosting it. Usage: tests/e2e/run.sh [--user]
#   REPO_URL=<manifest URL> to install from another repository (e.g. the published one).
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

mkdir -p "$WORK/media"
[[ -f $WORK/media/Quiet.webm ]] || ffmpeg -loglevel error -y \
    -f lavfi -i testsrc2=size=320x180:rate=25 -f lavfi -i "sine=frequency=440:sample_rate=48000" \
    -af volume=-26dB -t 120 -c:v libvpx -b:v 200k -c:a libopus "$WORK/media/Quiet.webm"

# A plugin repository, served from this machine to the container, as GitHub releases do.
GATEWAY=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')
REPO_PORT=${REPO_PORT:-18097}
"$ROOT/scripts/package.sh" 1.0.0.0 "$WORK/repo" "http://$GATEWAY:$REPO_PORT/plooum-volume-boost.zip" "e2e build" >/dev/null
python3 -m http.server "$REPO_PORT" --bind "$GATEWAY" --directory "$WORK/repo" >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null; cleanup' EXIT

docker volume create "$NAME-config" >/dev/null
docker run -d --name "$NAME" "${USER_ARGS[@]}" -p "127.0.0.1:$PORT:8096" \
    -v "$NAME-config:/config" -v "$WORK/media:/media:ro" "$IMAGE" >/dev/null

[[ -d node_modules/playwright-core ]] || npm install --silent --no-audit --no-fund
docker logs -f "$NAME" > "$WORK/server.log" 2>&1 &
BASE=http://127.0.0.1:$PORT REPO_URL=${REPO_URL:-http://$GATEWAY:$REPO_PORT/manifest.json} CONTAINER=$NAME node test.mjs
echo "--- plugin lines from the server log"
docker logs "$NAME" 2>&1 | grep -i "volume" | head -5 || true
