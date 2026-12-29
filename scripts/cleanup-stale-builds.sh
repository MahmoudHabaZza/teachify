#!/usr/bin/env bash
# Remove stale local build/deploy scratch artifacts.
# Never touches the active apps/web/.next build, node_modules, storage uploads,
# or tracked git content. Safe to run after every deploy.
set -euo pipefail

ROOT="${1:-/var/www/teachify}"

count=0

# Old Next.js build snapshots (active build is apps/web/.next)
while IFS= read -r -d '' path; do
  rm -rf -- "$path"
  count=$((count + 1))
done < <(find "$ROOT/apps/web" -maxdepth 1 -type d \( \
  -name '.next.*' -o -name '.next-*' -o -name '.theme-deploy-*' \) -print0 2>/dev/null || true)

# Old deploy scratch directories/backups (keep tracked .deploy-backup)
while IFS= read -r -d '' path; do
  rm -rf -- "$path"
  count=$((count + 1))
done < <(find "$ROOT" -maxdepth 1 \( \
  -name '.deploy-*' -o -name '.globals-css-backup-*' \) ! -name '.deploy-backup' -print0 2>/dev/null || true)

# Rotated Laravel logs older than 7 days
find "$ROOT/apps/api/storage/logs" -maxdepth 1 -name 'laravel-*.log' -mtime +7 -delete 2>/dev/null || true

echo "[cleanup] removed $count stale artifact(s)"
