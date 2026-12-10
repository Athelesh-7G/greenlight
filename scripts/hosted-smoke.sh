#!/usr/bin/env bash
# Smoke test for a running Greenlight deployment (hosted or local). Read-only apart from one Guided demo case.
#
#   bash scripts/hosted-smoke.sh https://<your-app>.onrender.com
#   bash scripts/hosted-smoke.sh https://<your-app>.fly.dev
#   bash scripts/hosted-smoke.sh --allow-open http://localhost:3130     # local keyless run only (CI job 2)
#
# Default mode FAILS unless the Live garage is locked: /api/garage/status says login_required:true, GET /api/cases
# without a cookie is 401, and a garage login with an empty or a wrong passcode is refused. --allow-open accepts an
# open garage, but only when /api/config says Live speech is unavailable (the local keyless judge run).
#
# This script never takes, reads or prints a secret: it accepts only a base URL and the one flag, sends no passcode
# except an empty one and a random wrong one, and keeps only the Guided demo's own session cookie (in a temp file
# that is deleted on exit).
set -uo pipefail

usage() { echo "usage: $0 [--allow-open] <base-url>" >&2; exit 2; }

ALLOW_OPEN=0
BASE=""
for arg in "$@"; do
  case "$arg" in
    --allow-open) ALLOW_OPEN=1 ;;
    -h|--help) usage ;;
    -*) echo "unknown option: $arg" >&2; usage ;;
    *) [ -z "$BASE" ] || usage; BASE="$arg" ;;
  esac
done
[ -n "$BASE" ] || usage
BASE="${BASE%/}"
case "$BASE" in
  http://*|https://*) ;;
  *) echo "base URL must start with http:// or https://" >&2; exit 2 ;;
esac
# No credentials in the URL (user:pass@host), and no path, query or fragment: an origin only.
rest="${BASE#*://}"
case "$rest" in
  *@*) echo "base URL must not contain credentials" >&2; exit 2 ;;
  */*|*\?*|*\#*) echo "base URL must be an origin only (no path, query or fragment)" >&2; exit 2 ;;
esac

WORK="$(mktemp -d)"
JAR="${WORK}/demo-cookies.txt"
trap 'rm -rf "$WORK"' EXIT

FAILS=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; FAILS=$((FAILS + 1)); }

# GET/POST helper: prints the HTTP status; the body goes to $WORK/body. Never sends cookies unless asked.
req() { # method path [json-body] [jar]
  local method="$1" path="$2" data="${3:-}" jar="${4:-}"
  local args=(-sS --max-time 20 -o "${WORK}/body" -w '%{http_code}' -X "$method")
  [ -n "$data" ] && args+=(-H 'content-type: application/json' --data "$data")
  [ -n "$jar" ] && args+=(-b "$jar" -c "$jar")
  curl "${args[@]}" "${BASE}${path}" 2>/dev/null || echo "000"
}
body() { cat "${WORK}/body" 2>/dev/null; }

echo "Greenlight smoke test against ${BASE} ($([ "$ALLOW_OPEN" = 1 ] && echo 'mode: --allow-open' || echo 'mode: hosted, garage must be locked'))"

# A free host may be asleep (Render spins down after idle): wait up to 120 s for the first answer.
code="000"
for _ in $(seq 1 24); do
  code="$(req GET /api/health)"
  [ "$code" = "200" ] && break
  sleep 5
done
if [ "$code" = "200" ] && body | grep -q '"status":"ok"'; then pass "GET /api/health -> 200, status ok"; else fail "GET /api/health -> ${code} (expected 200 with status ok)"; fi

code="$(req GET /api/config)"
cfg="$(body)"
if [ "$code" = "200" ] && echo "$cfg" | grep -q '"liveAvailable":'; then pass "GET /api/config -> 200 ${cfg}"; else fail "GET /api/config -> ${code}"; fi
live_available=0; echo "$cfg" | grep -q '"liveAvailable":true' && live_available=1
sample_enabled=0; echo "$cfg" | grep -q '"sampleEnabled":true' && sample_enabled=1

code="$(req GET /)"
if [ "$code" = "200" ] && body | grep -q 'Greenlight'; then pass "GET / -> 200, page says Greenlight"; else fail "GET / -> ${code} (expected 200 containing 'Greenlight')"; fi
for p in /verify /diag/mic; do
  code="$(req GET "$p")"
  if [ "$code" = "200" ]; then pass "GET ${p} -> 200"; else fail "GET ${p} -> ${code} (expected 200)"; fi
done

# ---- Live garage access ----
code="$(req GET /api/garage/status)"
st="$(body)"
locked=0; echo "$st" | grep -q '"login_required":true' && locked=1
if [ "$ALLOW_OPEN" = 1 ]; then
  if [ "$locked" = 1 ]; then pass "garage locked (login_required:true)"
  elif [ "$live_available" = 0 ]; then pass "garage open, allowed by --allow-open because Live speech is unavailable (liveAvailable:false)"
  else fail "garage open while Live speech is available: never allowed, even with --allow-open"; fi
else
  if [ "$code" = "200" ] && [ "$locked" = 1 ]; then pass "GET /api/garage/status -> login_required:true"
  else fail "GET /api/garage/status -> ${code} login_required is not true: the Live garage is OPEN to anyone. Set GARAGE_PASSCODE (docs/DEPLOY.md)"; fi

  code="$(req GET /api/cases)"
  if [ "$code" = "401" ]; then pass "GET /api/cases without a cookie -> 401"; else fail "GET /api/cases without a cookie -> ${code} (expected 401)"; fi

  refused() { case "$1" in 401|403|503) return 0 ;; *) return 1 ;; esac; }
  code="$(req POST /api/garage/login '{"passcode":""}')"
  if refused "$code"; then pass "garage login with an empty passcode refused (${code})"; else fail "garage login with an empty passcode -> ${code} (expected 401/403/503)"; fi
  wrong="smoke-wrong-$(date +%s)-${RANDOM}${RANDOM}"
  code="$(req POST /api/garage/login "{\"passcode\":\"${wrong}\"}")"
  if refused "$code"; then pass "garage login with a wrong passcode refused (${code})"; else fail "garage login with a wrong passcode -> ${code} (expected 401/403/503)"; fi
fi

# ---- Guided demo: a demo session opens its own case only ----
if [ "$sample_enabled" = 1 ]; then
  cid="smoke-$(date +%s)-${RANDOM}"
  code="$(req POST /api/sample/start "{\"scenario_id\":\"S1\",\"command_id\":\"${cid}\"}" "$JAR")"
  case_id="$(body | sed -n 's/.*"case_id":"\([^"]*\)".*/\1/p')"
  if [ "$code" = "201" ] && [ -n "$case_id" ]; then pass "Guided demo start (S1) -> 201, case ${case_id}"; else fail "Guided demo start (S1) -> ${code}"; fi
  if [ -n "$case_id" ]; then
    code="$(req GET "/api/cases/${case_id}" '' "$JAR")"
    if [ "$code" = "200" ]; then pass "Guided demo session opens its own case -> 200"; else fail "Guided demo session GET its own case -> ${code}"; fi
    code="$(req GET /api/cases/not-this-case '' "$JAR")"
    if [ "$code" = "403" ]; then pass "Guided demo session cannot open another case -> 403"; else fail "Guided demo session GET another case -> ${code} (expected 403)"; fi
    req POST /api/sample/leave '{}' "$JAR" >/dev/null
  fi
else
  echo "SKIP  Guided demo (sampleEnabled is false on this deployment)"
fi

if [ "$FAILS" -eq 0 ]; then echo "SMOKE PASSED"; exit 0; fi
echo "SMOKE FAILED (${FAILS} check(s))"; exit 1
