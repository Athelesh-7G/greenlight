#!/usr/bin/env bash
# B6 Task 9: scan the FULL git history (every blob ever committed on any ref) before a push.
#  (a) .env values (fixed strings; never printed) and (b) key patterns from scripts/secret-scan.sh, in any blob;
#  (c) audio other than the maintainer's own samples/*.m4a (any .wav/.mp3/.ogg/.webm/.aac/.flac, or audio anywhere else);
#  (d) usage logs, .env files, data/ or out/ files; (e) blobs over 1 MB. Prints file paths only. Exit 1 on any finding.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0
git rev-list --objects --all > "$tmp/objects.txt"
git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' < <(cut -d' ' -f1 "$tmp/objects.txt") | awk '$1=="blob"' > "$tmp/blobs.txt"
# map blob -> path (from rev-list --objects)
awk 'NF>=2 {print $1" "$2}' "$tmp/objects.txt" > "$tmp/paths.txt"
echo "history: $(git rev-list --all | wc -l | tr -d ' ') commits, $(wc -l < "$tmp/blobs.txt" | tr -d ' ') blobs"

paths_of() { awk -v h="$1" '$1==h {print $2}' "$tmp/paths.txt"; }

# (a) + (b): write each blob to a file once and grep them all.
mkdir "$tmp/b"
while read -r _ sha _size _; do git cat-file blob "$sha" > "$tmp/b/$sha"; done < "$tmp/blobs.txt"
if [ -f .env ]; then
  grep -E '^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=' .env | sed -E "s/^[^=]*=//; s/\r$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^['\"]//; s/['\"]$//" | awk 'length($0) >= 8' > "$tmp/values.txt" || true
  chmod 600 "$tmp/values.txt"
  if [ -s "$tmp/values.txt" ]; then
    hits="$(grep -l -a -F -f "$tmp/values.txt" "$tmp"/b/* 2>/dev/null || true)"
    if [ -n "$hits" ]; then echo "FAIL (a): a .env value appears in the history in:"; for h in $hits; do paths_of "$(basename "$h")" | sed 's/^/  /'; done; fail=1; fi
  fi
fi
PATTERNS=(
  '(^|[^A-Za-z0-9_])sk-[A-Za-z0-9_-]{20,}'
  'sk_live_[A-Za-z0-9]{10,}'
  'AKIA[0-9A-Z]{16}'
  'ghp_[A-Za-z0-9]{30,}'
  '(key|token|secret|passcode|password)[A-Za-z0-9_-]*["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"']?([0-9a-fA-F]{32,}|[A-Za-z0-9+/_-]{32,}={0,2})'
)
for p in "${PATTERNS[@]}"; do
  hits="$(grep -l -I -i -E -e "$p" "$tmp"/b/* 2>/dev/null || true)"
  for h in $hits; do
    for f in $(paths_of "$(basename "$h")"); do
      case "$f" in scripts/secret-scan.sh|scripts/history-scan.sh) ;; *) echo "FAIL (b): key-like pattern in history: $f"; fail=1 ;; esac
    done
  done
done
# (c), (d), (e) by path and size.
while read -r _ sha size _; do
  for f in $(paths_of "$sha"); do
    case "$f" in
      samples/*.m4a) [[ "$f" == samples/*/* ]] && { echo "FAIL (c): audio outside the maintainer set: $f"; fail=1; } ;;
      *.wav|*.mp3|*.ogg|*.webm|*.aac|*.flac|*.m4a|*.opus) echo "FAIL (c): audio file in history: $f"; fail=1 ;;
    esac
    case "$f" in
      .env|.env.local|*/.env|*usage.jsonl|data/*|out/*|samples/recorded-audio/*) echo "FAIL (d): private or generated file in history: $f"; fail=1 ;;
    esac
    [ "$size" -gt 1048576 ] && { echo "FAIL (e): blob over 1 MB: $f ($size bytes)"; fail=1; }
  done
done < "$tmp/blobs.txt"
echo "audio in history: $(grep -E '\.(m4a|wav|mp3|ogg|webm|aac|flac|opus)$' "$tmp/paths.txt" | awk '{print $2}' | sort -u | tr '\n' ' ')"
[ "$fail" = 0 ] && echo "history-scan: OK" || { echo "history-scan: FAILED"; exit 1; }
