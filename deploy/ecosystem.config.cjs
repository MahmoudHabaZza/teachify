/**
 * PM2 process contract for high-availability single-VPS deployment.
 *
 * Two independent Next.js SSR processes (ports 3000 / 3001) sit behind the
 * nginx `teachify_web` upstream so a deploy or a crash of either process never
 * interrupts tenant traffic. The other processes are isolated by queue so a
 * poisoned Bunny upload job cannot stall billing, notifications or grading.
 *
 * `NEXT_DIST_DIR_BLUE` / `NEXT_DIST_DIR_GREEN` are supplied by deploy.sh so
 * each slot runs against an immutable build directory.
 */
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const API = path.join(ROOT, 'apps', 'api');
const WEB = path.join(ROOT, 'apps', 'web');
const ARTISAN = path.join(API, 'artisan');
const NEXT_BIN = path.join(WEB, 'node_modules', 'next', 'dist', 'bin', 'next');

const common = {
  cwd: API,
  autorestart: true,
  instances: 1,
  exec_mode: 'fork',
  max_memory_restart: '512M',
};

module.exports = {
  apps: [
    {
      name: 'teachify-frontend',
      script: NEXT_BIN,
      args: 'start -p 3000',
      cwd: WEB,
      autorestart: true,
      instances: 1,
      exec_mode: 'fork',
      kill_timeout: 60000,
      max_memory_restart: '700M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        NEXT_DIST_DIR: process.env.NEXT_DIST_DIR_BLUE || '.next',
      },
    },
    {
      name: 'teachify-frontend-green',
      script: NEXT_BIN,
      args: 'start -p 3001',
      cwd: WEB,
      autorestart: true,
      instances: 1,
      exec_mode: 'fork',
      kill_timeout: 60000,
      max_memory_restart: '700M',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        NEXT_DIST_DIR: process.env.NEXT_DIST_DIR_GREEN || '.next',
      },
    },
    {
      ...common,
      name: 'teachify-reverb',
      script: ARTISAN,
      args: 'reverb:start --host=127.0.0.1 --port=8080 --no-interaction',
      kill_timeout: 20000,
    },
    {
      ...common,
      name: 'teachify-queue',
      script: ARTISAN,
      args: 'queue:work --sleep=3 --tries=3 --max-time=3600 --max-jobs=1000',
      kill_timeout: 120000,
    },
    {
      ...common,
      name: 'teachify-scheduler',
      script: ARTISAN,
      args: 'schedule:work',
      kill_timeout: 30000,
    },
    {
      ...common,
      name: 'teachify-queue-usage',
      script: ARTISAN,
      args: 'queue:work --queue=usage --sleep=10 --tries=3 --timeout=300 --max-time=3600 --max-jobs=1000',
      kill_timeout: 300000,
    },
    {
      ...common,
      name: 'teachify-queue-grading',
      script: ARTISAN,
      args: 'queue:work --queue=grading --sleep=3 --tries=3 --timeout=600 --max-time=3600 --max-jobs=200',
      kill_timeout: 600000,
    },
    {
      ...common,
      name: 'teachify-queue-notifications',
      script: ARTISAN,
      args: 'queue:work --queue=notifications --sleep=3 --tries=3 --timeout=60 --max-time=3600 --max-jobs=500',
      kill_timeout: 60000,
    },
    {
      ...common,
      name: 'teachify-queue-bunny',
      script: ARTISAN,
      args: 'queue:work --queue=bunny,bunny-high --sleep=3 --tries=3 --timeout=7200 --max-time=14400 --max-jobs=1000',
      // Let an in-flight large video push finish cleanly on deploy instead of
      // killing it halfway through (assembled chunks stay intact either way).
      kill_timeout: 7200000,
      max_memory_restart: '1024M',
    },
    {
      name: 'teachify-translator',
      script: '/home/deplo/.local/bin/libretranslate',
      args: '--host 127.0.0.1 --port 5000 --load-only ar,en --disable-web-ui --req-limit -1 --char-limit 24000 --batch-limit 64 --threads 2',
      cwd: '/home/deplo',
      autorestart: true,
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '2G',
    },
  ],
};
