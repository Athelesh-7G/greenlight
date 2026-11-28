#!/usr/bin/env bash
# Reports whether each required variable in .env is non-empty. Never prints values.
set -euo pipefail
cd "$(dirname "$0")/.."

is_set() {
  local name="$1"
  if [ ! -f .env ]; then echo no; return; fi
  # Take the last assignment for the name; strip CR, surrounding whitespace and optional quotes.
  local value
  value="$(grep -E "^[[:space:]]*${name}[[:space:]]*=" .env | tail -n 1 | sed -E "s/^[^=]*=//; s/\r$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^['\"]//; s/['\"]$//" || true)"
  if [ -n "$value" ]; then echo yes; else echo no; fi
}

if [ ! -f .env ]; then echo ".env file: missing"; fi
echo "SARVAM_API_KEY set: $(is_set SARVAM_API_KEY)"
echo "GARAGE_PASSCODE set: $(is_set GARAGE_PASSCODE)"
