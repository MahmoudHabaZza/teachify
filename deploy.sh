#!/bin/bash
set -e

# ============================================
# Teachify Deploy Script
# Usage: bash /var/www/teachify/deploy.sh
# ============================================

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

PROJECT="/var/www/teachify"
API="$PROJECT/apps/api"
WEB="$PROJECT/apps/web"

log()  { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
ok()   { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
fail() { echo -e "${RED}[✗]${NC} $1"; exit 1; }

START=$(date +%s)

# ── 1. Git Pull ──────────────────────────────
log "Pulling latest changes from deploy branch..."
cd "$PROJECT"
git pull origin deploy || fail "git pull failed"

# Detect what changed
API_CHANGED=false
WEB_CHANGED=false

if git diff --name-only HEAD@{1} HEAD 2>/dev/null | grep -q "^apps/api/"; then
  API_CHANGED=true
fi
if git diff --name-only HEAD@{1} HEAD 2>/dev/null | grep -q "^apps/web/"; then
  WEB_CHANGED=true
fi

# If can't detect (first run or squash), treat as both changed
if ! $API_CHANGED && ! $WEB_CHANGED; then
  API_CHANGED=true
  WEB_CHANGED=true
fi

echo ""
if $API_CHANGED; then ok "API changes detected"; fi
if $WEB_CHANGED; then ok "Web changes detected"; fi
echo ""

# ── 2. Fix .env.production ───────────────────
if $API_CHANGED; then
  log "Fixing .env.production values..."
  cd "$API"

  # Remove .env.production so it doesn't override the real .env values
  # when Laravel loads .env.{APP_ENV} on top of .env. The .env file is
  # the single source of truth for all runtime configuration.
  rm -f "$API/.env.production" && ok ".env.production removed (live .env takes precedence)" || true
  ok ".env.production checked"
fi

# ── 2b. Shared storage permissions ───────────
# PHP-FPM runs as www-data while PM2 queue workers / scheduler run as deplo.
# Both are in the www-data group, so setgid dirs (2775) + group-writable files
# (0664) let either user append to the same log/storage files. Without this,
# a log file created by one user causes "Permission denied" for the other.
log "Fixing shared storage permissions..."
cd "$API"

STORAGE_DIRS=(
  "storage"
  "storage/app"
  "storage/app/public"
  "storage/app/uploads"
  "storage/scan-temp"
  "storage/framework"
  "storage/framework/cache"
  "storage/framework/cache/data"
  "storage/framework/sessions"
  "storage/framework/testing"
  "storage/framework/views"
)
for dir in "${STORAGE_DIRS[@]}"; do
  if [ -d "$dir" ] && [ "$(stat -c '%U' "$dir" 2>/dev/null)" = "deplo" ]; then
    chgrp www-data "$dir" 2>/dev/null || true
    chmod 2775 "$dir" 2>/dev/null || true
  fi
done

LOGS="$API/storage/logs"
if [ -d "$LOGS" ] && [ "$(stat -c '%U' "$LOGS" 2>/dev/null)" != "deplo" ]; then
  # Cannot chmod/chgrp a www-data-owned dir without root: recreate it as
  # deplo:www-data with setgid and move the existing logs into place.
  OLD_LOGS="$API/storage/.logs-prev-$$"
  mv "$LOGS" "$OLD_LOGS"
  mkdir -m 2775 "$LOGS"
  chgrp www-data "$LOGS" 2>/dev/null || true
  find "$OLD_LOGS" -mindepth 1 -maxdepth 1 -exec mv -t "$LOGS" -- {} + 2>/dev/null || true
  rmdir "$OLD_LOGS" 2>/dev/null || true
fi
if [ -d "$LOGS" ]; then
  chgrp www-data "$LOGS" 2>/dev/null || true
  chmod 2775 "$LOGS" 2>/dev/null || true

  # Files without the group-write bit (e.g. 0644 from an older PHP-FPM umask)
  # cannot be made writable without owning them; archive them so Laravel
  # recreates fresh 0664 group-writable files.
  ARCHIVE="$API/storage/logs-archive-$(date +%Y%m%d-%H%M%S)"
  if find "$LOGS" -maxdepth 1 -type f ! -perm -g=w -print -quit | grep -q .; then
    mkdir -p "$ARCHIVE"
    find "$LOGS" -maxdepth 1 -type f ! -perm -g=w -exec mv -t "$ARCHIVE" -- {} + 2>/dev/null || true
    warn "Archived non-group-writable logs to $ARCHIVE"
  fi

  # Fix group/permissions on the deplo-owned log files we can change.
  find "$LOGS" -maxdepth 1 -type f -user deplo -exec chgrp www-data {} + 2>/dev/null || true
  find "$LOGS" -maxdepth 1 -type f -user deplo -exec chmod 664 {} + 2>/dev/null || true
fi

# Recursively fix hash subdirectories (e.g. storage/framework/cache/data/42/69)
# created by CLI commands running as deplo without inheriting www-data as group.
# The rate limiter uses the file cache store (CACHE_LIMITER_STORE=file), so a
# single deplo-owned 0775 subdir makes PHP-FPM fail with fopen(...): No such
# file or directory when writing throttle counters.
find "$API/storage" -type d -user deplo -exec chgrp www-data {} + 2>/dev/null || true
find "$API/storage" -type d -user deplo -exec chmod g+rwx,g+s {} + 2>/dev/null || true
find "$API/storage/framework/cache/data" -type d -exec chmod g+rwx,g+s {} + 2>/dev/null || true
find "$API/storage/framework/cache/data" -type f -user deplo -exec chmod g+rw {} + 2>/dev/null || true
ok "storage permissions fixed"

# ── 3. Backend (API) ─────────────────────────
if $API_CHANGED; then
  log "Setting up API..."
  cd "$API"

  log "  → composer install"
  composer install --no-dev --optimize-autoloader --no-interaction --quiet 2>/dev/null || \
    composer install --no-dev --optimize-autoloader --no-interaction
  ok "composer install done"

  log "  → artisan migrate"
  php artisan migrate --force 2>/dev/null && ok "migrations done" || warn "migrations skipped or failed"

  log "  → clearing & caching config"
  php artisan config:clear --quiet 2>/dev/null
  php artisan config:cache --quiet 2>/dev/null && ok "config cached" || warn "config cache failed"

  log "  → caching routes"
  php artisan route:cache --quiet 2>/dev/null && ok "routes cached" || warn "route cache failed"

  log "  → caching views"
  php artisan view:cache --quiet 2>/dev/null && ok "views cached" || warn "view cache failed"

  log "  → storage:link"
  php artisan storage:link --quiet 2>/dev/null && ok "storage link done" || warn "storage link already exists or failed"

  # Clear old logs (keep last 7 days)
  find "$API/storage/logs" -name "laravel-*.log" -mtime +7 -delete 2>/dev/null || true
fi

# ── 4. Frontend (Web) ────────────────────────
if $WEB_CHANGED; then
  log "Setting up Web..."
  cd "$WEB"

  log "  → npm ci"
  npm ci --silent 2>/dev/null || npm install
  ok "npm install done"

  log "  → npm run build"
  npm run build
  ok "frontend build done"
fi

# ── 5. Restart PM2 ───────────────────────────
log "Restarting PM2 processes..."
cd "$PROJECT"
pm2 restart all 2>/dev/null && ok "PM2 restarted" || warn "PM2 restart failed (might not be running)"

# ── 6. Cleanup stale build artifacts ─────────
log "Cleaning stale build artifacts..."
bash "$PROJECT/scripts/cleanup-stale-builds.sh" "$PROJECT" && ok "stale artifacts cleaned" || warn "cleanup skipped"

# ── Summary ──────────────────────────────────
END=$(date +%s)
DURATION=$((END - START))

echo ""
echo -e "${GREEN}═══════════════════════════════════════${NC}"
echo -e "${GREEN}  Deploy completed in ${DURATION}s${NC}"
echo -e "${GREEN}═══════════════════════════════════════${NC}"
echo ""
