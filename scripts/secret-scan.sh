#!/usr/bin/env bash
# Fails (exit 1) if a secret could leak. Prints file names only, never the matched value.
#  (a) any non-empty .env value of length >= 8 appears in any file of the working tree
#      (a superset of the non-ignored files, client/dist and the docker build context);
#  (b) common key patterns appear in non-ignored files or client/dist.
# Excluded everywhere: node_modules, .git, .env itself, package-lock.json.
set -uo pipefail
cd "$(dirname "$0")/.."

SELF="scripts/secret-scan.sh"
fail=0
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

is_excluded() {
  case "$1" in
    node_modules/*|*/node_modules/*|.git/*|.env|package-lock.json) return 0 ;;
    *) return 1 ;;
  esac
}

# ---- File lists -------------------------------------------------------------
# All files on disk (covers ignored outputs such as out/, client/dist and the build context).
find . -type f \
  -not -path './node_modules/*' -not -path './.git/*' -not -path '*/node_modules/*' \
  -not -name '.env' -not -name 'package-lock.json' \
  | sed 's|^\./||' | sort > "$tmp/all.txt"

# Non-ignored files (what would be committed) plus the built client bundle.
{
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    git ls-files --cached --others --exclude-standard
  else
    cat "$tmp/all.txt"
  fi
  [ -d client/dist ] && find client/dist -type f
} | sort -u | while IFS= read -r f; do
  [ -f "$f" ] || continue
  is_excluded "$f" && continue
  printf '%s\n' "$f"
done > "$tmp/tracked.txt"

# ---- (a) .env values --------------------------------------------------------
if [ -f .env ]; then
  # Values only, never echoed: written to a private temp file used as fixed-string patterns.
  grep -E '^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=' .env \
    | sed -E "s/^[^=]*=//; s/\r$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^['\"]//; s/['\"]$//" \
    | awk 'length($0) >= 6' > "$tmp/values.txt" || true
  chmod 600 "$tmp/values.txt"
  if [ -s "$tmp/values.txt" ]; then
    hits="$(tr '\n' '\0' < "$tmp/all.txt" | xargs -0 grep -l -a -F -f "$tmp/values.txt" -- 2>/dev/null || true)"
    if [ -n "$hits" ]; then
      echo "FAIL (a): a value from .env appears in these files:"
      printf "%s\n" "$hits" | sed "s|^|  |"
      fail=1
    fi
  fi
fi

# ---- (b) key patterns -------------------------------------------------------
PATTERNS=(
  '(^|[^A-Za-z0-9_])sk-[A-Za-z0-9_-]{20,}'
  'sk_live_[A-Za-z0-9]{10,}'
  '(^|[^A-Za-z0-9_])sk_[a-z0-9]{6,}_[A-Za-z0-9]{16,}'
  'AKIA[0-9A-Z]{16}'
  'ghp_[A-Za-z0-9]{30,}'
  '(key|token|secret|passcode|password)[A-Za-z0-9_-]*["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"']?([0-9a-fA-F]{32,}|[A-Za-z0-9+/_-]{32,}={0,2})'
)
grep -v -x -F "$SELF" "$tmp/tracked.txt" > "$tmp/scan_b.txt" || true
for p in "${PATTERNS[@]}"; do
  hits="$(tr '\n' '\0' < "$tmp/scan_b.txt" | xargs -0 grep -l -I -i -E -e "$p" -- 2>/dev/null || true)"
  if [ -n "$hits" ]; then
    echo "FAIL (b): a key-like pattern appears in these files:"
    printf "%s\n" "$hits" | sed "s|^|  |"
    fail=1
  fi
done

if [ "$fail" -ne 0 ]; then
  echo "secret-scan: FAILED"
  exit 1
fi
echo "secret-scan: OK ($(wc -l < "$tmp/tracked.txt" | tr -d ' ') non-ignored files pattern-checked, $(wc -l < "$tmp/all.txt" | tr -d ' ') files checked for .env values)"
