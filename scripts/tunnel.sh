#!/usr/bin/env bash
# Exposes http://localhost:3000 over HTTPS with a Cloudflare quick tunnel (for the iPhone mic test).
#   bash scripts/tunnel.sh            foreground; prints the https URL; Ctrl-C to stop
#   bash scripts/tunnel.sh --verify   runs ~25 s, curls /api/health through the tunnel, then stops
# Requires: the app running on port 3000 (docker compose up), and cloudflared (brew install cloudflared).
set -uo pipefail
TARGET="http://localhost:3000"
URL_RE='https://[a-z0-9-]+\.trycloudflare\.com'

command -v cloudflared >/dev/null 2>&1 || { echo "cloudflared not found. Install it with: brew install cloudflared"; exit 1; }
curl -fsS --max-time 3 "${TARGET}/api/health" >/dev/null 2>&1 || echo "WARNING: nothing answers at ${TARGET}/api/health. Start the app first (docker compose up)."

if [ "${1:-}" != "--verify" ]; then
  echo "Starting tunnel to ${TARGET} (Ctrl-C to stop)..."
  shown=""
  cloudflared tunnel --no-autoupdate --url "$TARGET" 2>&1 | while IFS= read -r line; do
    if [ -z "$shown" ] && url="$(printf '%s' "$line" | grep -oE "$URL_RE" | head -n 1)" && [ -n "$url" ]; then
      shown=1
      echo ""
      echo "  Tunnel URL:      ${url}"
      echo "  iPhone mic test: ${url}/diag/mic"
      echo ""
    fi
    case "$line" in *" ERR "*) echo "$line" ;; esac
  done
  exit 0
fi

# --verify: run for at most ~25 s in the background, capture the URL, curl health through it.
log="$(mktemp)"
cloudflared tunnel --no-autoupdate --url "$TARGET" >"$log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; rm -f "$log"' EXIT

url=""
for _ in $(seq 1 25); do
  url="$(grep -oE "$URL_RE" "$log" | head -n 1 || true)"
  [ -n "$url" ] && break
  sleep 1
done
if [ -z "$url" ]; then
  echo "TUNNEL VERIFY FAILED: no trycloudflare URL within 25 s. cloudflared output:"
  cat "$log"
  exit 1
fi
echo "Tunnel URL: ${url}"

# DNS for a fresh quick-tunnel hostname takes a few seconds to appear, and the local resolver may cache
# the early "not found" answer. Resolve through Cloudflare DNS-over-HTTPS first, then the system resolver.
sleep 5
for _ in $(seq 1 20); do
  if body="$(curl -fsS --max-time 6 --doh-url https://cloudflare-dns.com/dns-query "${url}/api/health" 2>/dev/null || curl -fsS --max-time 6 "${url}/api/health" 2>/dev/null)"; then
    echo "GET ${url}/api/health -> ${body}"
    echo "TUNNEL VERIFY PASSED"
    exit 0
  fi
  sleep 1
done
echo "TUNNEL VERIFY FAILED: ${url}/api/health did not answer. Last curl error:"
curl -sS --max-time 4 "${url}/api/health" 2>&1 || true
echo "cloudflared output (tail):"
tail -n 30 "$log"
exit 1
