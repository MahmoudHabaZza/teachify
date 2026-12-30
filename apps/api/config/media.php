<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Permanent user asset storage disk
    |--------------------------------------------------------------------------
    |
    | New permanent user-generated assets (avatars, scanned question images,
    | and media-library uploads when Bunny is not configured) are written to
    | this filesystem disk. It defaults to "public" to preserve the current
    | single-server behaviour.
    |
    | For multi-node deployments set this to a shared / object-storage disk
    | (for example "s3", which is already configured in filesystems.php) so
    | any web node can serve the asset. Existing local assets are preserved
    | and continue to be served through the "public" disk symlink; only new
    | writes honour this setting.
    |
    */

    'storage_disk' => env('MEDIA_STORAGE_DISK', 'public'),

    /*
    |--------------------------------------------------------------------------
    | Resumable upload sessions
    |--------------------------------------------------------------------------
    |
    | A large video can legitimately take hours to reach the server on a slow
    | link. Sessions live for 24 hours and are RENEWED on every confirmed chunk
    | (or resume/finalize request), so an active upload never dies halfway just
    | because it crossed an old 120-minute wall-clock deadline. The GC only
    | reclaims sessions that have been idle for the grace period below.
    |
    */

    'resumable_session_ttl_minutes' => env('MEDIA_RESUMABLE_TTL_MINUTES', 1440),

    'resumable_session_grace_minutes' => env('MEDIA_RESUMABLE_GRACE_MINUTES', 1440),

    /** Per-attempt timeout for the server -> Bunny Stream upload (seconds). */
    'resumable_bunny_push_timeout_seconds' => env('MEDIA_BUNNY_PUSH_TIMEOUT_SECONDS', 1800),

    /*
    |--------------------------------------------------------------------------
    | Upload fault isolation budgets
    |--------------------------------------------------------------------------
    |
    | Bounded per-session and per-tenant parallel chunk slots stop a single
    | upload (or one tenant's retry storm) from saturating the dedicated
    | upload PHP-FPM pool. Excess requests receive a retryable HTTP 429; the
    | browser chunk engine retries the same chunk with backoff.
    |
    */
    'upload_max_parallel_chunks_per_session' => env('MEDIA_UPLOAD_SESSION_SLOTS', 6),
    'upload_max_parallel_chunks_per_tenant' => env('MEDIA_UPLOAD_TENANT_SLOTS', 12),
    'upload_slot_ttl_seconds' => env('MEDIA_UPLOAD_SLOT_TTL', 90),

];
