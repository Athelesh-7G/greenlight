#!/usr/bin/env bash
# B6 Task 10: clone the PUSHED repository (never the working directory) into a temp dir, assert the commit, start it
# with docker compose and NO .env and NO samples/recorded-audio, then run the clone's own headless-browser Sample check
# (S1 end to end + S2, S3, S4, GATE; screenshots and axe into this repo's docs/screens/) and prove zero outbound
# requests (network guard count 0 and no guard log lines). Tears everything down afterwards.
# Usage: bash scripts/fresh-clone-check.sh [repo-url] [expected-commit]
set -euo pipefail
REPO="${1:-https://github.com/Athelesh-7G/greenlight.git}"
EXPECT="${2:-}"
PORT="${GL_PORT:-3000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
PROJECT=greenlight-fresh
cleanup() {
  (cd "$TMP/greenlight" 2>/dev/null && docker compose -p "$PROJECT" down -v >/dev/null 2>&1) || true
}
trap cleanup EXIT
fail() { echo "FRESH-CLONE CHECK FAILED: $*"; exit 1; }

echo "==> git clone $REPO"
t0=$(date +%s)
git clone --quiet "$REPO" "$TMP/greenlight"
cd "$TMP/greenlight"
HEAD="$(git rev-parse HEAD)"
echo "    cloned HEAD: $HEAD"
if [ -n "$EXPECT" ] && [ "$HEAD" != "$EXPECT" ]; then fail "HEAD $HEAD is not the expected pushed commit $EXPECT"; fi
[ -e .env ] && fail ".env exists in the clone"
[ -e samples/recorded-audio ] && fail "samples/recorded-audio exists in the clone (Bulbul audio must not be in the repository)"
echo "    .env present: no; samples/recorded-audio present: no"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then fail "port $PORT is busy (set GL_PORT or stop the other app)"; fi

echo "==> docker compose build --no-cache, then up -d (no .env)"
t1=$(date +%s)
GL_PORT="$PORT" docker compose -p "$PROJECT" build --no-cache >"$TMP/build.log" 2>&1 || { tail -20 "$TMP/build.log"; fail "docker compose build failed"; }
GL_PORT="$PORT" docker compose -p "$PROJECT" up -d >/dev/null 2>"$TMP/build.err" || { tail -20 "$TMP/build.err"; fail "docker compose up failed"; }
t2=$(date +%s)
for _ in $(seq 1 90); do curl -fs "http://localhost:$PORT/api/health" >/dev/null 2>&1 && break; sleep 1; done
HEALTH="$(curl -fs "http://localhost:$PORT/api/health")" || fail "no health answer"
t3=$(date +%s)
echo "    /api/health -> $HEALTH"
echo "    clone $((t1 - t0)) s, no-cache build + start $((t2 - t1)) s, healthy after $((t3 - t2)) s"
curl -fs "http://localhost:$PORT/" | grep -q "Speech provider key not set" && echo "    GET / says 'Speech provider key not set': yes"

echo "==> headless browser: the clone's scripts/sample-check.ts against the container"
(cd "$ROOT" && node "$TMP/greenlight/scripts/sample-check.ts" "http://localhost:$PORT") | grep -v "^     strip:"
t4=$(date +%s)
LOGS="$(docker compose -p "$PROJECT" logs 2>&1)"
GUARD_LINES="$(printf '%s\n' "$LOGS" | grep -c 'network guard' || true)"
echo "    container log lines from the network guard (refused outbound requests): $GUARD_LINES"
[ "$GUARD_LINES" = "0" ] || fail "the container attempted outbound requests"
printf '%s\n' "$LOGS" | grep -m1 "Mode: sample" || fail "container did not start in sample mode"
echo "    browser check took $((t4 - t3)) s"
echo "FRESH-CLONE CHECK PASSED for $HEAD"
