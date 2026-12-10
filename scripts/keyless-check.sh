#!/usr/bin/env bash
# AT-3 keyless judge path: build and start the COMMITTED repo from a fresh clone with no .env,
# check /api/health and the main page, then tear everything down.
set -uo pipefail
# Never pipe curl into grep -q here: grep exits at the first match, curl gets SIGPIPE and pipefail
# turns that into an intermittent failure. Capture the body first, then grep a here-string.
cd "$(dirname "$0")/.."
REPO="$(pwd)"
PROJECT="${GL_KEYLESS_PROJECT:-greenlight-keyless}"   # override when another worktree runs this check at the same time
PORT="${GL_PORT:-3000}"   # host port; GL_PORT=3002 when 3000 is taken (the compose file maps it to 3000 inside)
export GL_PORT="$PORT"
BASE="http://localhost:${PORT}"
WORK="$(mktemp -d)"
CLONE="${WORK}/greenlight"

compose() { (cd "$CLONE" && env -u SARVAM_API_KEY -u GARAGE_PASSCODE docker compose -p "$PROJECT" "$@"); }

cleanup() {
  if [ -d "$CLONE" ]; then compose down --remove-orphans >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

fail() {
  echo "KEYLESS CHECK FAILED: $1"
  if [ -d "$CLONE" ]; then
    echo "---- docker compose ps ----"; compose ps -a || true
    echo "---- docker compose logs ----"; compose logs --no-color --tail=200 || true
  fi
  exit 1
}

docker info >/dev/null 2>&1 || fail "Docker is not running. Start Docker Desktop and retry."

echo "==> Fresh clone of committed HEAD ($(git -C "$REPO" rev-parse --short HEAD)) into $CLONE"
git clone --quiet --no-hardlinks "$REPO" "$CLONE" || fail "git clone failed"
[ -e "$CLONE/.env" ] && fail "fresh clone unexpectedly contains .env"
echo "    .env present in clone: no"

echo "==> Making sure port ${PORT} is free"
# Stop a previous run of this check if one was left behind.
docker compose -p "$PROJECT" down --remove-orphans >/dev/null 2>&1 || true
if lsof -nP -iTCP:${PORT} -sTCP:LISTEN >/dev/null 2>&1; then
  echo "    Port ${PORT} is in use by:"
  lsof -nP -iTCP:${PORT} -sTCP:LISTEN || true
  docker ps --filter "publish=${PORT}" --format '    container {{.Names}} ({{.Image}})' || true
  fail "port ${PORT} is busy; stop that process (e.g. 'docker compose down' in the repo) and retry"
fi

echo "==> docker compose -p ${PROJECT} up -d --build (no .env, no keys in environment)"
compose up -d --build || fail "docker compose up failed"

echo "==> Polling ${BASE}/api/health (up to 90 s)"
healthy=""
for _ in $(seq 1 90); do
  if body="$(curl -fsS --max-time 2 "${BASE}/api/health" 2>/dev/null)"; then healthy="$body"; break; fi
  sleep 1
done
[ -n "$healthy" ] || fail "/api/health did not respond within 90 s"
echo "    /api/health -> ${healthy}"
grep -q '"status":"ok"' <<<"$healthy" || fail "/api/health did not report status ok"

cfg="$(curl -fsS --max-time 5 "${BASE}/api/config")" || fail "/api/config failed"
echo "    /api/config -> ${cfg}"
[ "$cfg" = '{"liveAvailable":false,"mode":"sample","sampleEnabled":true,"liveDemoUrl":null}' ] || fail "/api/config should be exactly {\"liveAvailable\":false,\"mode\":\"sample\",\"sampleEnabled\":true,\"liveDemoUrl\":null} with no key"

page="$(curl -fsS --max-time 5 "${BASE}/")" || fail "GET / failed"
grep -q 'Greenlight' <<<"$page" || fail "main page does not contain 'Greenlight'"
grep -q 'Speech provider key not set' <<<"$page" || fail "main page does not contain 'Speech provider key not set'"
echo "    GET / contains 'Greenlight': yes"
echo "    GET / contains 'Speech provider key not set': yes"

mic="$(curl -fsS --max-time 5 -o /dev/null -w '%{http_code}' "${BASE}/diag/mic")" || fail "GET /diag/mic failed"
[ "$mic" = "200" ] || fail "/diag/mic returned ${mic}"
echo "    GET /diag/mic -> ${mic}"
# B6: Sample mode works keyless: the picker page and five recorded scenarios, and no outbound request so far.
smp="$(curl -fsS --max-time 5 -o /dev/null -w '%{http_code}' "${BASE}/sample")" || fail "GET /sample failed"
[ "$smp" = "200" ] || fail "/sample returned ${smp}"
scen="$(curl -fsS --max-time 5 "${BASE}/api/sample/scenarios")" || fail "GET /api/sample/scenarios failed"
nsc="$(grep -o '"id":"[A-Z0-9]*"' <<<"$scen" | tr '\n' ' ')"
case "$nsc" in *S1*S2*S3*S4*GATE*) ;; *) fail "expected scenarios S1 S2 S3 S4 GATE, got: ${nsc}" ;; esac
health2="$(curl -fsS --max-time 5 "${BASE}/api/health")" || fail "second /api/health failed"
grep -q '"outbound_requests_blocked":0' <<<"$health2" || fail "sample mode should report 0 outbound requests"
echo "    GET /sample -> ${smp}; scenarios: ${nsc}; outbound requests blocked so far: 0"
# B4: the public /verify page and its synthetic sample record work without keys (judges' path).
ver="$(curl -fsS --max-time 5 -o /dev/null -w '%{http_code}' "${BASE}/verify")" || fail "GET /verify failed"
[ "$ver" = "200" ] || fail "/verify returned ${ver}"
seed="$(curl -fsS --max-time 5 "${BASE}/samples/receipt-seed.json")" || fail "GET /samples/receipt-seed.json failed"
grep -q '"format": "greenlight-receipt/1"' <<<"$seed" || fail "/samples/receipt-seed.json missing or not a record file"
echo "    GET /verify -> ${ver}; /samples/receipt-seed.json is a greenlight-receipt/1 file"

user="$(compose exec -T greenlight id -un 2>/dev/null | tr -d '\r')"
echo "    container user: ${user:-unknown}"
[ "$user" != "root" ] || fail "container runs as root"

status="$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q greenlight)" 2>/dev/null || echo unknown)"
echo "    docker HEALTHCHECK status: ${status}"

echo "==> docker compose -p ${PROJECT} down (its test volume is kept; never down -v)"
compose down --remove-orphans >/dev/null 2>&1 || fail "docker compose down failed"
echo "KEYLESS CHECK PASSED"
