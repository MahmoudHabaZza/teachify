#!/usr/bin/env bash
# Unified deploy for teachify (frontend + API caches).
# Usage on the server: bash /var/www/teachify/deploy.sh
set -e

ROOT=/var/www/teachify
WEB=/var/www/teachify/apps/web
API=/var/www/teachify/apps/api

echo "==> Pulling latest code (deploy branch)"
cd "$ROOT"
git pull --ff-only

echo "==> Clearing API config/route/cache bootstrap"
( cd "$API" && php artisan optimize:clear )

echo "==> Rebuilding frontend (clean .next)"
( cd "$WEB" && rm -rf .next && NEXT_TELEMETRY_DISABLED=1 npm run build )

echo "==> Restarting frontend"
pm2 restart teachify-frontend --update-env
pm2 save

echo "==> Done"
