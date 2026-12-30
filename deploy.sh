#!/usr/bin/env bash
# ============================================================================
# Teachify zero-downtime deploy
# Usage: bash /var/www/teachify/deploy.sh
#
# Design goals:
#   * No `pm2 restart all` — two independent Next.js slots sit behind the nginx
#     `teachify_web` upstream; only ONE slot is recycled per deploy while the
#     other serves 100% of tenant traffic.
#   * Immutable Next.js builds: `npm run build` writes to NEXT_DIST_DIR
#     (.next-release-<ts>) instead of mutating the live .next directory.
#   * No `config:clear` gap: Laravel caches are regenerated atomically while
#     PHP-FPM keeps serving.
#   * Upload traffic uses a dedicated PHP-FPM pool and bounded concurrency, so
#     a failing upload never starves tenant API requests.
#   * Health gates + slot rollback on failure.
# ============================================================================
set -Eeuo pipefail

PROJECT="/var/www/teachify"
API="$PROJECT/apps/api"
WEB="$PROJECT/apps/web"
ECOSYSTEM="$PROJECT/deploy/ecosystem.config.cjs"
TS="$(date +%Y%m%d-%H%M%S)"
BUILD_NAME=".next-release-${TS}"
SLOT_STATE="$PROJECT/.deploy-active-slot"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
log()  { echo -e "${CYAN}[$(date +%H:%M:%S)]${NC} $1"; }
ok()   { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
fail() { echo -e "${RED}[✗]${NC} $1"; exit 1; }

START=$(date +%s)
PREV_HEAD="$(cd "$PROJECT" && git rev-parse HEAD)"

api_ok() {
  local code
  code="$(curl -s -o /dev/null -m 8 -w '%{http_code}' -H 'Host: geo-top.teachify.tech' \
    'https://geo-top.teachify.tech/api/v1/health/ready')" || return 1
  [ "$code" = "200" ]
}

web_port_ok() {
  local port="$1" code
  code="$(curl -s -o /dev/null -m 10 -w '%{http_code}' -H 'Host: geo-top.teachify.tech' \
    "http://127.0.0.1:${port}/")" || return 1
  [ "$code" = "200" ]
}

wait_for_port() {
  local label="$1" port="$2" i
  for i in $(seq 1 30); do
    if web_port_ok "$port"; then return 0; fi
    sleep 2
  done
  warn "Timed out waiting for ${label}"
  return 1
}

restart_slot() {
  local slot="$1" dist="$2" name port
  if [ "$slot" = "blue" ]; then
    name="teachify-frontend"; port=3000
    NEXT_DIST_DIR_BLUE="$dist" pm2 delete "$name" >/dev/null 2>&1 || true
    NEXT_DIST_DIR_BLUE="$dist" pm2 start "$ECOSYSTEM" --only "$name" --update-env >/dev/null
  else
    name="teachify-frontend-green"; port=3001
    pm2 delete "$name" >/dev/null 2>&1 || true
    NEXT_DIST_DIR_GREEN="$dist" pm2 start "$ECOSYSTEM" --only "$name" --update-env >/dev/null
  fi
  if wait_for_port "${name} (:${port})" "$port"; then
    ok "${name} healthy on :${port} (${dist})"
    return 0
  fi
  return 1
}

# ── 1. Git pull (atomic file swap; running processes keep their old code) ──
log "Pulling latest changes from deploy branch..."
cd "$PROJECT"
git pull origin deploy || fail "git pull failed"
PREV_HEAD="$(git rev-parse HEAD@{1} 2>/dev/null || echo "$PREV_HEAD")"
CHANGED="$(git diff --name-only "$PREV_HEAD" HEAD 2>/dev/null || true)"

API_CHANGED=false; WEB_CHANGED=false; LOCK_CHANGED=false
if printf '%s\n' "$CHANGED" | grep -q '^apps/api/'; then API_CHANGED=true; fi
if printf '%s\n' "$CHANGED" | grep -q '^apps/web/'; then WEB_CHANGED=true; fi
if printf '%s\n' "$CHANGED" | grep -q '^apps/web/package-lock.json$'; then LOCK_CHANGED=true; fi
if [ -z "$CHANGED" ]; then API_CHANGED=true; WEB_CHANGED=true; fi

echo ""
$API_CHANGED && ok "API changes detected" || warn "No API changes"
$WEB_CHANGED && ok "Web changes detected" || warn "No Web changes"
echo ""

# ── 2. Shared storage permissions (www-data <-> deplo group access) ──
log "Checking shared storage permissions..."
cd "$API"
STORAGE_DIRS=(
  "storage" "storage/app" "storage/app/public" "storage/app/uploads"
  "storage/scan-temp" "storage/framework" "storage/framework/cache"
  "storage/framework/cache/data" "storage/framework/sessions"
  "storage/framework/testing" "storage/framework/views"
)
for dir in "${STORAGE_DIRS[@]}"; do
  if [ -d "$dir" ] && [ "$(stat -c '%U' "$dir" 2>/dev/null)" = "deplo" ]; then
    chgrp www-data "$dir" 2>/dev/null || true
    chmod 2775 "$dir" 2>/dev/null || true
  fi
done
find "$API/storage" -type d -user deplo -exec chgrp www-data {} + 2>/dev/null || true
find "$API/storage" -type d -user deplo -exec chmod g+rwx,g+s {} + 2>/dev/null || true
find "$API/storage/framework/cache/data" -type f -user deplo -exec chmod g+rw {} + 2>/dev/null || true
ok "storage permissions checked"

# ── 3. Backend (API) — prepare before touching live traffic ──
if $API_CHANGED; then
  log "Preparing API..."
  cd "$API"
  rm -f "$API/.env.production" 2>/dev/null || true

  if echo "$CHANGED" | grep -q '^apps/api/composer'; then
    log "  → composer install"
    composer install --no-dev --optimize-autoloader --no-interaction --quiet
    ok "composer install done"
  fi

  log "  → artisan migrate"
  php artisan migrate --force || fail "migrations failed"

  # Never call config:clear on live traffic: that leaves a window with no
  # bootstrap/cache/config.php and every PHP request fails with a 500.
  log "  → atomic config/route/view cache refresh"
  php artisan config:cache --quiet || fail "config:cache failed"
  php artisan route:cache --quiet || warn "route:cache failed"
  php artisan view:cache --quiet || warn "view:cache failed"
  php artisan storage:link --quiet 2>/dev/null || true
  ok "API caches ready"
fi

# ── 4. Frontend (Web) — immutable build, never touches live .next ──
WEB_READY=false
if $WEB_CHANGED; then
  log "Building Web into ${BUILD_NAME}..."
  cd "$WEB"

  if $LOCK_CHANGED; then
    # Atomic node_modules swap: live Next processes already hold their loaded
    # modules; the new build gets a fresh dependency tree.
    DEPS="$WEB/.deps-${TS}"
    mkdir -p "$DEPS"
    cp package.json package-lock.json "$DEPS/"
    (cd "$DEPS" && npm ci --silent)
    mv "$WEB/node_modules" "$WEB/.node-modules-old-${TS}"
    mv "$DEPS/node_modules" "$WEB/node_modules"
    rmdir "$DEPS" 2>/dev/null || true
    ok "node_modules swapped atomically"
  fi

  NEXT_DIST_DIR="$BUILD_NAME" npm run build || fail "frontend build failed (live build untouched)"
  ok "frontend built into ${BUILD_NAME}"
  WEB_READY=true
fi

# ── 5. Rolling restart of PM2 workers (one at a time) ──
cd "$PROJECT"
if $API_CHANGED; then
  log "Gracefully recycling API PM2 workers (rolling, one at a time)..."
  for name in teachify-reverb teachify-scheduler teachify-queue-usage \
              teachify-queue-grading teachify-queue-notifications teachify-queue; do
    pm2 reload "$name" >/dev/null 2>&1 && ok "reloaded ${name}" || warn "reload ${name} skipped"
    if ! api_ok; then warn "API unhealthy after ${name}, continuing with health gate"; fi
  done
  # The Bunny upload worker last: kill_timeout lets an in-flight large video
  # push finish before the process exits.
  pm2 reload teachify-queue-bunny >/dev/null 2>&1 && ok "reloaded teachify-queue-bunny (graceful drain)" \
    || warn "reload teachify-queue-bunny skipped"
fi

if $WEB_READY; then
  [ -f "$SLOT_STATE" ] || echo "blue" > "$SLOT_STATE"
  [ -f "$PROJECT/.deploy-last-good-blue" ] || echo ".next" > "$PROJECT/.deploy-last-good-blue"
  [ -f "$PROJECT/.deploy-last-good-green" ] || echo ".next" > "$PROJECT/.deploy-last-good-green"
  CURRENT_SLOT="$(cat "$SLOT_STATE" 2>/dev/null || echo blue)"
  if [ "$CURRENT_SLOT" = "blue" ]; then NEXT_SLOT="green"; else NEXT_SLOT="blue"; fi
  LAST_GOOD="$(cat "$PROJECT/.deploy-last-good-${NEXT_SLOT}" 2>/dev/null || echo .next)"

  log "Recycling ${NEXT_SLOT} frontend slot (${LAST_GOOD} -> ${BUILD_NAME}); other slot stays online..."
  if ! restart_slot "$NEXT_SLOT" "$BUILD_NAME"; then
    warn "New build unhealthy — rolling ${NEXT_SLOT} back to ${LAST_GOOD}"
    restart_slot "$NEXT_SLOT" "$LAST_GOOD" || fail "Rollback slot failed (other slot still serving)"
    fail "Deploy rolled back: new build failed health check"
  fi
  echo "$BUILD_NAME" > "$PROJECT/.deploy-last-good-${NEXT_SLOT}"
  echo "$NEXT_SLOT" > "$SLOT_STATE"
fi

# ── 6. Graceful nginx / PHP-FPM reload (only installs runtime config) ──
if command -v sudo >/dev/null 2>&1; then
  sudo -n php-fpm8.4 -t >/dev/null 2>&1 && sudo -n systemctl reload php8.4-fpm 2>/dev/null || true
  sudo -n nginx -t >/dev/null 2>&1 && sudo -n systemctl reload nginx 2>/dev/null || true
fi

# ── 7. Health gate ──
log "Running post-deploy health checks..."
api_ok || fail "API readiness check failed"
web_port_ok 3000 || warn "Frontend :3000 not healthy (watchdog will recover; :3001 serves)"
web_port_ok 3001 || warn "Frontend :3001 not healthy (watchdog will recover; :3000 serves)"
if ! (web_port_ok 3000 || web_port_ok 3001); then
  fail "Both frontend slots unhealthy"
fi

bash "$PROJECT/scripts/cleanup-stale-builds.sh" "$PROJECT" && ok "stale artifacts cleaned" || warn "cleanup skipped"

END=$(date +%s)
echo ""
echo -e "${GREEN}═══════════════════════════════════════${NC}"
echo -e "${GREEN}  Zero-downtime deploy completed in $((END - START))s${NC}"
echo -e "${GREEN}═══════════════════════════════════════${NC}"
echo ""
