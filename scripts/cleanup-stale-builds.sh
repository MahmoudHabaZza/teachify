#!/usr/bin/env bash
# Remove stale local build/deploy scratch artifacts.
# Never touches the active or rollback Next.js release builds, node_modules,
# storage uploads, or tracked git content. Safe to run after every deploy.
set -euo pipefail

ROOT="${1:-/var/www/teachify}"
WEB="$ROOT/apps/web"

count=0
remove() {
  rm -rf -- "$1"
  count=$((count + 1))
}

# Preserve currently referenced release builds (active + rollback per slot).
KEEP=()
for marker in "$ROOT"/.deploy-last-good-*; do
  [ -f "$marker" ] || continue
  value="$(cat "$marker")"
  case "$value" in
    .next-release-*) KEEP+=("$value") ;;
  esac
done

is_kept() {
  local candidate="$1" kept
  for kept in "${KEEP[@]:-}"; do
    [ "$kept" = "$candidate" ] && return 0
  done
  return 1
}

# Keep the two newest immutable Next release builds beyond referenced ones.
mapfile -t releases < <(find "$WEB" -maxdepth 1 -type d -name '.next-release-*' -printf '%T@ %f\n' 2>/dev/null \
  | sort -nr | awk '{print $2}')
index=0
for dir in "${releases[@]:-}"; do
  index=$((index + 1))
  if [ "$index" -gt 2 ] && ! is_kept "$dir"; then
    remove "$WEB/$dir"
  fi
done

# Old Next.js build snapshots / dependency swaps
while IFS= read -r -d '' path; do
  remove "$path"
done < <(find "$WEB" -maxdepth 1 -type d \( \
  -name '.next.*' -o -name '.next-*' -o -name '.deps-*' \
  -o -name '.theme-deploy-*' \) ! -name '.next-release-*' -print0 2>/dev/null || true)

# Keep the newest old node_modules snapshot so a still-warm Next slot that
# lazily requires a module is never broken by cleanup.
mapfile -t old_deps < <(find "$WEB" -maxdepth 1 -type d -name '.node-modules-old-*' -printf '%T@ %f\n' 2>/dev/null \
  | sort -nr | awk '{print $2}')
index=0
for dir in "${old_deps[@]:-}"; do
  index=$((index + 1))
  if [ "$index" -gt 1 ]; then remove "$WEB/$dir"; fi
done

# Old deploy scratch directories/backups (keep tracked .deploy-backup and
# state markers used by blue/green rollback).
while IFS= read -r -d '' path; do
  remove "$path"
done < <(find "$ROOT" -maxdepth 1 \( \
  -name '.deploy-*' -o -name '.globals-css-backup-*' \) \
  ! -name '.deploy-backup' \
  ! -name '.deploy-active-slot' \
  ! -name '.deploy-last-good-*' -print0 2>/dev/null || true)

# Rotated Laravel logs older than 7 days
find "$ROOT/apps/api/storage/logs" -maxdepth 1 -name 'laravel-*.log' -mtime +7 -delete 2>/dev/null || true

echo "[cleanup] removed $count stale artifact(s)"
