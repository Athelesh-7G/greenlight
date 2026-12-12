#!/usr/bin/env bash
# Stage launcher (finale): ONE command starts the stage server with the stage flags, after refusing unsafe setups.
#
#   scripts/stage-start.sh <public tunnel URL>            # build the client, then run the server in the foreground
#   scripts/stage-start.sh --dry-run <public tunnel URL>  # print the banner and the command; build and start nothing
#
# Refuses (exit 1) when GL_VOICE_DEBUG, GL_SECOND_TRANSLATOR or GL_TELUGU_UNREVIEWED is set in the environment or in
# .env, or when .env lacks SARVAM_API_KEY or GARAGE_PASSCODE. A bad or missing URL prints the usage (exit 2).
# Secrets are never printed: only "set" or "missing".
#
# STAGE_DIR (default $HOME/greenlight-stage) holds data/ (DATA_DIR, persistent) and signing.key (GL_SIGNING_KEY_FILE,
# outside DATA_DIR; the server creates it with mode 0600 when missing). STAGE_ENV_FILE (default .env) exists for the
# tests only. Works on macOS bash 3.2.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT=3160
FORBIDDEN="GL_VOICE_DEBUG GL_SECOND_TRANSLATOR GL_TELUGU_UNREVIEWED"
ENV_FILE="${STAGE_ENV_FILE:-.env}"
STAGE_DIR="${STAGE_DIR:-$HOME/greenlight-stage}"

usage() {
  echo "Usage: scripts/stage-start.sh [--dry-run] <public tunnel URL>"
  echo "  The URL starts with https:// and has no slash at the end, for example:"
  echo "  scripts/stage-start.sh https://example-words.trycloudflare.com"
}

refuse() {
  echo "REFUSED: $1" >&2
  exit 1
}

dry_run=0
url=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    *)
      if [ -n "$url" ]; then usage >&2; exit 2; fi
      url="$arg"
      ;;
  esac
done

# An origin only: https://host[:port], no path, no trailing slash, nothing after the host.
if ! printf '%s' "$url" | grep -Eq '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$'; then
  usage >&2
  exit 2
fi

# The value of NAME in the env file (last uncommented assignment, quotes stripped), or empty. Never printed.
env_file_value() {
  [ -f "$ENV_FILE" ] || return 0
  grep -E "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=" "$ENV_FILE" | tail -n 1 \
    | sed -E 's/^[^=]*=[[:space:]]*//; s/[[:space:]]+#.*$//; s/[[:space:]]*$//; s/^"(.*)"$/\1/; '"s/^'(.*)'\$/\\1/" || true
}

# True when NAME has an uncommented assignment in the env file (any value).
env_file_has() {
  [ -f "$ENV_FILE" ] && grep -Eq "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=" "$ENV_FILE"
}

# (a) Development-only flags must never reach the stage: not in the environment, not in .env.
for name in $FORBIDDEN; do
  if [ -n "$(eval "printf '%s' \"\${$name+set}\"")" ]; then
    refuse "$name is set in this terminal's environment. It must never be set on stage. Run: unset $name"
  fi
  if env_file_has "$name"; then
    refuse "$name is set in $ENV_FILE. It must never be set on stage. Delete that line from $ENV_FILE."
  fi
done

# (b) Live mode needs the speech key and the garage passcode in .env. Example values count as missing (as in the server).
key="$(env_file_value SARVAM_API_KEY)"
pass="$(env_file_value GARAGE_PASSCODE)"
lower() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }
case "$(lower "$key")" in
  your-sarvam-api-key-here|your-sarvam-api-key|replace-with-your-sarvam-api-key) key="" ;;
esac
case "$(lower "$pass")" in
  change-me-123|change-me|changeme|choose-your-own-passcode) pass="" ;;
esac
key_state=missing; [ -n "$key" ] && key_state=set
pass_state=missing; [ -n "$pass" ] && pass_state=set
key=""; pass=""
if [ "$key_state" = missing ] || [ "$pass_state" = missing ]; then
  echo "SARVAM_API_KEY: $key_state" >&2
  echo "GARAGE_PASSCODE: $pass_state" >&2
  refuse "$ENV_FILE needs both SARVAM_API_KEY and GARAGE_PASSCODE for the stage (Live mode with a garage passcode)."
fi

DATA_DIR="$STAGE_DIR/data"
KEY_FILE="$STAGE_DIR/signing.key"
key_file_state="will be created at first start"
[ -f "$KEY_FILE" ] && key_file_state="exists"

# (e) The exact command: these flags and nothing else.
CMD=(env GL_VOICE=1 GL_DOMAIN_RO=1 GL_TELUGU=1 GL_SAMPLE_ENABLED=1 "GL_SIGNING_KEY_FILE=$KEY_FILE" "DATA_DIR=$DATA_DIR" "PORT=$PORT" "GL_PUBLIC_URL=$url" node "--env-file=$ENV_FILE" server/index.ts)

# (f) Banner: non-secret flags with values, secrets as set/missing.
echo "=============================================================="
echo " Greenlight STAGE server"
echo "=============================================================="
echo " GL_VOICE=1             voice commands on"
echo " GL_DOMAIN_RO=1         RO service on"
echo " GL_TELUGU=1            Telugu (reviewed) on"
echo " GL_SAMPLE_ENABLED=1    Guided demo on"
echo " PORT=$PORT"
echo " GL_PUBLIC_URL=$url"
echo " DATA_DIR=$DATA_DIR"
echo " GL_SIGNING_KEY_FILE=$KEY_FILE ($key_file_state)"
echo " SARVAM_API_KEY: $key_state"
echo " GARAGE_PASSCODE: $pass_state"
echo " GL_VOICE_DEBUG, GL_SECOND_TRANSLATOR, GL_TELUGU_UNREVIEWED: not set"
echo "--------------------------------------------------------------"
echo " Run \`npm run stage:check -- $url\` in a second terminal"
echo "=============================================================="

if [ "$dry_run" = 1 ]; then
  echo "DRY RUN: would run npm run build, then:"
  echo "${CMD[*]}"
  exit 0
fi

# (c) Persistent stage data (not /tmp); the signing key sits next to it, outside DATA_DIR.
mkdir -p "$DATA_DIR"

# (d) Build the client, then (e) run the server in the foreground (Ctrl-C stops it).
npm run build
exec "${CMD[@]}"
