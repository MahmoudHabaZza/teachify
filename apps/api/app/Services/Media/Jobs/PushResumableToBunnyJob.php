<?php

namespace App\Services\Media\Jobs;

use App\Models\MediaAsset;
use App\Models\MediaUploadSession;
use App\Models\Scopes\TenantScope;
use App\Models\Tenant;
use App\Services\Media\ResumableUploadService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Push an already-assembled resumable upload to Bunny. Dispatched by
 * ResumableUploadService::finalize() for stream (video) uploads so the HTTP
 * request returns immediately instead of blocking on the (potentially long)
 * server-to-Bunny upload and tripping nginx/fastcgi timeouts.
 */
class PushResumableToBunnyJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    /** Large videos need longer than the default 60s worker timeout. */
    public int $timeout = 3600;

    public int $backoff = 60;

    /** Must match the dedicated Bunny supervisor worker (default workers are too short). */
    public const QUEUE = 'bunny';

    public int $sessionId;

    public ?int $tenantId;

    public function __construct(int $sessionId, ?int $tenantId = null)
    {
        $this->sessionId = $sessionId;
        $this->tenantId = $tenantId;

        // Illuminate\Bus\Queueable already declares an untyped $queue property.
        // Redeclaring it here (even typed) makes the trait/class composition
        // fatal in PHP 8.4, so set it through the trait's own API instead.
        $this->onQueue(self::QUEUE);
    }

    public function handle(ResumableUploadService $service): void
    {
        $session = MediaUploadSession::withoutGlobalScope(TenantScope::class)
            ->find($this->sessionId);

        if (! $session || $session->completed) {
            return;
        }

        // The user deleted the video while it was uploading. Never recreate the
        // Bunny video or push bytes for a cancelled/soft-deleted asset.
        $assetTrashed = $session->asset
            ? $session->asset->trashed()
            : ($session->media_asset_id !== null
                && ! \App\Models\MediaAsset::withoutGlobalScope(TenantScope::class)
                    ->withTrashed()->whereKey($session->media_asset_id)->exists());
        if ($session->status === 'cancelled' || $assetTrashed) {
            try {
                $service->purgeTemporaryArtifacts($session, $service->getAssembledPath($session));
            } catch (Throwable) {
                // GC will reclaim any remaining staged bytes.
            }
            return;
        }

        if ($this->tenantId) {
            $tenant = Tenant::find($this->tenantId);
            if ($tenant) {
                app()->instance('currentTenant', $tenant);
            }
        }

        $assembledAbs = $service->getAssembledPath($session);

        if (! is_file($assembledAbs)) {
            throw new \RuntimeException(
                "Assembled file missing for upload session {$this->sessionId}; cannot push to Bunny.",
            );
        }

        try {
            $service->pushToBunny($session, $assembledAbs);
        } catch (Throwable $e) {
            Log::error('media: resumable stream push failed', [
                'session_id' => $this->sessionId,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            $asset = $session->asset;
            if ($asset) {
                $asset->forceFill([
                    'status' => 'failed',
                    'processing_status' => 'failed',
                    'metadata' => array_merge($asset->metadata ?? [], [
                        'processing_error' => $e->getMessage(),
                    ]),
                ])->save();
            }

            $session->forceFill([
                'status' => 'failed',
                'completed' => false,
            ])->save();

            throw $e;
        }

        // The asset may have been deleted while the bytes were being pushed.
        // In that case remove the Bunny video that pushToBunny() just created
        // and never mark the cancelled session as completed.
        $session->refresh();
        $currentAsset = $session->asset?->fresh();
        if ($session->status === 'cancelled' || ! $currentAsset || $currentAsset->trashed()) {
            $videoId = $currentAsset?->bunny_video_id ?: $currentAsset?->external_id;
            if ($videoId) {
                try {
                    app(\App\Services\Bunny\Contracts\BunnyStreamInterface::class)->deleteVideo((string) $videoId);
                } catch (Throwable) {
                    // Best effort; the session is still cancelled.
                }
            }
            try {
                $service->purgeTemporaryArtifacts($session, $assembledAbs);
            } catch (Throwable) {
            }
            return;
        }

        // Best-effort cleanup. The queue worker runs as a different user
        // (deplo) than the php-fpm process (www-data) that created the upload
        // directory, so it may lack write permission to delete those files.
        // Never let a cleanup failure mark the (already successful) upload as
        // failed — leave orphaned chunks for the upload GC to reclaim instead.
        try {
            $service->purgeTemporaryArtifacts($session, $assembledAbs);
        } catch (Throwable $e) {
            Log::warning('media: resumable cleanup failed (non-fatal)', [
                'session_id' => $this->sessionId,
                'error' => $e->getMessage(),
            ]);
        }

        $session->forceFill(['status' => 'completed', 'completed' => true])->save();
    }
}
