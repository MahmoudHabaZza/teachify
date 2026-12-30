#!/usr/bin/env bash
# ============================================================================
# Teachify fault-isolation watchdog (run every minute via systemd timer/cron).
#
# repairs ONE failed component at a time with a per-component cooldown. It
# never performs a broad restart, so a fault in one queue, tenant upload or
# frontend slot cannot cascade into a platform-wide outage.
# ============================================================================
set -Eeuo pipefail

PROJECT="/var/www/teachify"
LOCK="/tmp/teachify-watchdog.lock"
LOG="$PROJECT/logs/watchdog.log"
COOLDOWN_DIR="/tmp/teachify-watchdog-cooldown"
FAIL_DIR="/tmp/teachify-watchdog-fails"
ECOSYSTEM="$PROJECT/deploy/ecosystem.config.cjs"
COOLDOWN=300

mkdir -p "$(dirname "$LOG")" "$COOLDOWN_DIR" "$FAIL_DIR"

exec 9>"$LOCK"
if ! flock -n 9; then exit 0; fi

log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG"; }

# Keep the log bounded.
if [ -f "$LOG" ] && [ "$(stat -c %s "$LOG")" -gt 1048576 ]; then
  tail -c 524288 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

allow_repair() {
  local key="$1" marker="$COOLDOWN_DIR/$key"
  if [ -f "$marker" ] && [ "$(($(date +%s) - $(stat -c %Y "$marker")))" -lt "$COOLDOWN" ]; then
    return 1
  fi
  touch "$marker"
  return 0
}

http_ok() {
  local code
  code="$(curl -s -o /dev/null -m 8 -w '%{http_code}' "$@")" || return 1
  [ "$code" = "200" ]
}

# 1. Repair any stopped / errored PM2 process individually.
pm2 jlist | php -r '
  $j = json_decode(stream_get_contents(STDIN), true) ?: [];
  foreach ($j as $p) {
    $status = $p["pm2_env"]["status"] ?? "unknown";
    if ($status !== "online") echo $p["name"]."\n";
  }
' | sort -u | while IFS= read -r name; do
  [ -n "$name" ] || continue
  if allow_repair "pm2-$name"; then
    log "pm2 ${name} not online — reloading single process"
    pm2 reload "$name" >/dev/null 2>&1 || pm2 start "$ECOSYSTEM" --only "$name" --update-env >/dev/null 2>&1 || true
  fi
done

# 2. Repair a single failed frontend slot (the other slot keeps serving).
for pair in "3000:teachify-frontend" "3001:teachify-frontend-green"; do
  port="${pair%%:*}"; name="${pair##*:}"
  if http_ok -H 'Host: geo-top.teachify.tech' "http://127.0.0.1:${port}/"; then
    rm -f "$FAIL_DIR/$name"
    continue
  fi
  fails=$(($(cat "$FAIL_DIR/$name" 2>/dev/null || echo 0) + 1))
  echo "$fails" > "$FAIL_DIR/$name"
  if [ "$fails" -ge 2 ] && allow_repair "web-$name"; then
    log "frontend ${name} (:${port}) failed ${fails} checks — recycling slot"
    pm2 reload "$name" >/dev/null 2>&1 || pm2 restart "$name" >/dev/null 2>&1 || true
    echo 0 > "$FAIL_DIR/$name"
  fi
done

# 3. API readiness: graceful php-fpm reload if HTTP 503 persists.
if ! http_ok -H 'Host: geo-top.teachify.tech' 'https://geo-top.teachify.tech/api/v1/health/ready'; then
  fails=$(($(cat "$FAIL_DIR/api" 2>/dev/null || echo 0) + 1))
  echo "$fails" > "$FAIL_DIR/api"
  if [ "$fails" -ge 2 ] && allow_repair "api-fpm"; then
    log "API readiness failed ${fails} checks — gracefully reloading php-fpm"
    sudo -n php-fpm8.4 -t >/dev/null 2>&1 && sudo -n systemctl reload php8.4-fpm >/dev/null 2>&1 || true
    echo 0 > "$FAIL_DIR/api"
  fi
else
  echo 0 > "$FAIL_DIR/api"
fi

# 4. nginx / php-fpm service liveness.
for svc in nginx php8.4-fpm; do
  if ! systemctl is-active --quiet "$svc"; then
    if allow_repair "svc-$svc"; then
      log "service ${svc} inactive — restarting"
      sudo -n systemctl restart "$svc" >/dev/null 2>&1 || true
    fi
  fi
done
