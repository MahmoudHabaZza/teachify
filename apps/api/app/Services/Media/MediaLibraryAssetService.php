<?php

namespace App\Services\Media;

use App\Models\MediaAsset;
use App\Models\MediaAssetCaption;
use App\Models\MediaAssetUsage;
use App\Models\MediaAssetVariant;
use App\Models\MediaUploadChunk;
use App\Models\MediaUploadSession;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Repositories\MediaAssetRepository;
use App\Services\Bunny\BunnyCacheService;
use App\Services\Media\MediaStorage;
use App\Services\Bunny\BunnyQueueService;
use App\Services\Bunny\Events\MediaDeleted;
use App\Services\Bunny\Events\MediaDeleteFailed;
use App\Services\Bunny\Events\MediaDeleting;
use App\Services\Bunny\Exceptions\BunnyServiceException;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class MediaLibraryAssetService
{
    public function __construct(
        private readonly MediaAssetRepository $assets,
        private readonly MediaManager $manager,
        private readonly BunnyCacheService $cache,
        private readonly BunnyQueueService $queue,
        private readonly MediaStorage $storage,
    ) {}

    public function list(Tenant $tenant, array $params = []): LengthAwarePaginator
    {
        return $this->assets->list($tenant, $params);
    }

    public function find(Tenant $tenant, int $id): ?MediaAsset
    {
        return $this->assets->findForTenant($tenant, $id)?->load([
            'creator',
            'captions',
            'variants',
            'usages',
        ]);
    }

    public function findOrFail(Tenant $tenant, int $id): MediaAsset
    {
        return $this->assets->findOrFailForTenant($tenant, $id)->load([
            'creator',
            'captions',
            'variants',
            'usages',
        ]);
    }

    public function create(Tenant $tenant, TenantUser $uploader, array $data): MediaAsset
    {
        $asset = MediaAsset::create([
            'tenant_id' => $tenant->id,
            'uploader_id' => $uploader->id,
            'folder_id' => $data['folder_id'] ?? null,
            'type' => $data['type'] ?? 'file',
            'source' => $data['source'] ?? 'upload',
            'provider' => $data['provider'] ?? 'local',
            'provider_service' => $data['provider_service'] ?? null,
            'status' => $data['status'] ?? 'uploading',
            'processing_status' => $data['processing_status'] ?? 'uploading',
            'visibility' => $data['visibility'] ?? 'private',
            'storage_key' => $data['storage_key'] ?? null,
            'external_id' => $data['external_id'] ?? null,
            'bunny_video_id' => $data['bunny_video_id'] ?? null,
            'bunny_library_id' => $data['bunny_library_id'] ?? null,
            'bunny_storage_path' => $data['bunny_storage_path'] ?? null,
            'bunny_stream_url' => $data['bunny_stream_url'] ?? null,
            'cdn_url' => $data['cdn_url'] ?? null,
            'thumbnail_url' => $data['thumbnail_url'] ?? null,
            'preview_url' => $data['preview_url'] ?? null,
            'original_filename' => $data['original_filename'] ?? null,
            'original_name' => $data['original_name'] ?? $data['original_filename'],
            'title' => $data['title'] ?? null,
            'description' => $data['description'] ?? null,
            'tags' => $data['tags'] ?? [],
            'mime_type' => $data['mime_type'] ?? null,
            'extension' => $data['extension'] ?? null,
            'size_bytes' => $data['size_bytes'] ?? 0,
            'size' => $data['size'] ?? $data['size_bytes'] ?? 0,
            'duration' => $data['duration'] ?? null,
            'width' => $data['width'] ?? null,
            'height' => $data['height'] ?? null,
            'checksum' => $data['checksum'] ?? null,
            'metadata' => $data['metadata'] ?? [],
        ]);

        return $asset->refresh()->load(['folder', 'uploader']);
    }

    public function update(Tenant $tenant, MediaAsset $asset, array $data): MediaAsset
    {
        $fillable = [
            'title', 'description', 'tags', 'visibility', 'folder_id',
            'thumbnail_url', 'preview_url', 'cdn_url',
        ];

        $updates = [];
        foreach ($fillable as $field) {
            if (array_key_exists($field, $data)) {
                $updates[$field] = $data[$field];
            }
        }

        if (! empty($updates)) {
            $asset->forceFill($updates)->save();
        }

        return $asset->refresh()->load(['folder', 'uploader']);
    }

    /**
     * Synchronized deletion: provider storage first (Bunny for videos, local
     * disk for media), then the database record.
     *
     * Flow:
     *  1. Determine provider + service from asset metadata
     *  2. Dispatch MediaDeleting event
     *  3. Delete from the asset's provider — best effort
     *  4. Begin DB transaction
     *  5. Clean up pivot/related records
     *  6. Soft delete the asset
     *  7. Commit transaction
     *  8. Dispatch MediaDeleted event
     *  9. Invalidate caches + recalculate usage
     *
     * If Bunny deletion fails (e.g. expired subscription, object already gone)
     * the failure is logged and the local record is still removed so the user
     * can always clear their library. A queued retry job keeps trying to purge
     * the orphaned remote object.
     */
    public function softDelete(Tenant $tenant, MediaAsset $asset): void
    {
        $providerService = $this->resolveProviderService($asset);

        // Cancel any in-flight upload sessions BEFORE touching Bunny so that
        // parallel chunk writes / queued finalize requests cannot resurrect the
        // upload or recreate the Bunny video after it has been deleted.
        $this->cancelUploadSessions($asset);

        event(new MediaDeleting(
            $asset,
            $tenant->id,
            $asset->provider,
            $providerService,
        ));

        try {
            $this->deleteRemoteAsset($asset, $providerService);
        } catch (\Throwable $e) {
            Log::channel('bunny')->warning('Delete: provider storage deletion failed, continuing with record delete', [
                'asset_id' => $asset->id,
                'tenant_id' => $tenant->id,
                'provider' => $asset->provider,
                'provider_service' => $providerService,
                'storage_key' => $asset->bunny_storage_path ?: $asset->storage_key,
                'bunny_video_id' => $asset->bunny_video_id,
                'error' => $e->getMessage(),
                'code' => $e->getCode(),
            ]);

            event(new MediaDeleteFailed(
                $asset,
                $tenant->id,
                $asset->provider,
                $providerService,
                $e->getMessage(),
                $e->getCode() ?: null,
            ));

            $this->queueRetryForFailedAsset($asset, $e);
        }

        DB::transaction(function () use ($asset) {
            $this->cleanupRelatedRecords($asset);
            $asset->delete();
        });

        $this->logDeletionSuccess($asset, $tenant->id);
        $this->cache->invalidateStorage($asset->bunny_storage_path);
        $this->cache->invalidateUsage();
        $this->dispatchUsageRecalculation($tenant);

        event(new MediaDeleted(
            $tenant->id,
            $asset->bunny_storage_path ?: ($asset->bunny_video_id ?: (string) $asset->id),
            $providerService,
        ));
    }

    public function restore(Tenant $tenant, MediaAsset $asset): void
    {
        $asset->restore();
    }

    public function duplicate(Tenant $tenant, MediaAsset $asset): MediaAsset
    {
        return DB::transaction(function () use ($asset) {
            $copy = $asset->replicate();
            $copy->original_filename = $this->duplicateName($asset->original_filename ?? 'untitled');
            $copy->original_name = $copy->original_filename;
            $copy->title = $asset->title ? $this->duplicateName($asset->title) : null;
            $copy->created_at = now();
            $copy->updated_at = now();
            $copy->favorite_at = null;
            $copy->archived_at = null;
            $copy->pinned_at = null;
            $copy->save();

            return $copy->refresh()->load(['folder', 'uploader']);
        });
    }

    public function rename(Tenant $tenant, MediaAsset $asset, string $title): MediaAsset
    {
        $asset->forceFill(['title' => $title])->save();

        return $asset->refresh();
    }

    public function move(Tenant $tenant, MediaAsset $asset, ?int $folderId): MediaAsset
    {
        $asset->forceFill(['folder_id' => $folderId])->save();

        return $asset->refresh()->load('folder');
    }

    public function toggleFavorite(Tenant $tenant, MediaAsset $asset): MediaAsset
    {
        $asset->forceFill([
            'favorite_at' => $asset->favorite_at ? null : now(),
        ])->save();

        return $asset->refresh();
    }

    public function togglePin(Tenant $tenant, MediaAsset $asset): MediaAsset
    {
        $asset->forceFill([
            'pinned_at' => $asset->pinned_at ? null : now(),
        ])->save();

        return $asset->refresh();
    }

    public function archive(Tenant $tenant, MediaAsset $asset): MediaAsset
    {
        $asset->forceFill(['archived_at' => now()])->save();

        return $asset->refresh();
    }

    /**
     * Bulk delete with partial failure handling.
     *
     * Remote (Bunny) deletion is best-effort. Even when the object cannot be
     * removed from the CDN (expired credentials, already-deleted object, …) the
     * local record is still soft-deleted so the library can always be cleared.
     * Failures are collected and returned. Only a genuine local (DB) failure
     * prevents an asset from being removed from the library.
     *
     * @return array{deleted: int, failed: int, failures: array<int, array{asset_id: int, error: string}>, remote_failures: int}
     */
    public function bulkDelete(Tenant $tenant, array $ids): array
    {
        $assets = MediaAsset::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('id', $ids)
            ->get();

        $deleted = 0;
        $failures = [];
        $remoteFailures = 0;

        foreach ($assets as $asset) {
            $providerService = $this->resolveProviderService($asset);

            event(new MediaDeleting(
                $asset,
                $tenant->id,
                $asset->provider,
                $providerService,
            ));

            try {
                $this->deleteRemoteAsset($asset, $providerService);
            } catch (\Throwable $e) {
                $remoteFailures++;

                Log::channel('bunny')->warning('Bulk delete: provider storage deletion failed, continuing with record delete', [
                    'asset_id' => $asset->id,
                    'tenant_id' => $tenant->id,
                    'provider' => $asset->provider,
                    'provider_service' => $providerService,
                    'storage_key' => $asset->bunny_storage_path ?: $asset->storage_key,
                    'bunny_video_id' => $asset->bunny_video_id,
                    'error' => $e->getMessage(),
                    'code' => $e->getCode(),
                ]);

                event(new MediaDeleteFailed(
                    $asset,
                    $tenant->id,
                    $asset->provider,
                    $providerService,
                    $e->getMessage(),
                    $e->getCode() ?: null,
                ));

                $this->queueRetryForFailedAsset($asset, $e);
            }

            try {
                DB::transaction(function () use ($asset) {
                    $this->cleanupRelatedRecords($asset);
                    $asset->delete();
                });
            } catch (\Throwable $e) {
                $failures[] = [
                    'asset_id' => $asset->id,
                    'error' => $e->getMessage(),
                ];

                Log::channel('bunny')->error('Bulk delete: local record deletion failed', [
                    'asset_id' => $asset->id,
                    'tenant_id' => $tenant->id,
                    'error' => $e->getMessage(),
                ]);

                continue;
            }

            $deleted++;

            $this->logDeletionSuccess($asset, $tenant->id);
            $this->cache->invalidateStorage($asset->bunny_storage_path);

            event(new MediaDeleted(
                $tenant->id,
                $asset->bunny_storage_path ?: ($asset->bunny_video_id ?: (string) $asset->id),
                $providerService,
            ));
        }

        if ($deleted > 0) {
            try {
                $this->cache->invalidateUsage();
            } catch (\Throwable $e) {
                Log::channel('bunny')->warning('Failed to invalidate usage cache after bulk delete', [
                    'tenant_id' => $tenant->id,
                    'error' => $e->getMessage(),
                ]);
            }

            $this->dispatchUsageRecalculation($tenant);
        }

        return [
            'deleted' => $deleted,
            'failed' => count($failures),
            'failures' => $failures,
            'remote_failures' => $remoteFailures,
        ];
    }

    public function bulkRestore(Tenant $tenant, array $ids): int
    {
        return MediaAsset::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('id', $ids)
            ->onlyTrashed()
            ->restore();
    }

    public function bulkMove(Tenant $tenant, array $ids, ?int $folderId): int
    {
        return MediaAsset::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('id', $ids)
            ->update(['folder_id' => $folderId]);
    }

    public function bulkTag(Tenant $tenant, array $ids, array $tags): int
    {
        $count = 0;
        $assets = MediaAsset::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('id', $ids)
            ->get();

        foreach ($assets as $asset) {
            $existing = $asset->tags ?? [];
            $merged = array_values(array_unique(array_merge($existing, $tags)));
            $asset->forceFill(['tags' => $merged])->save();
            $count++;
        }

        return $count;
    }

    public function metrics(Tenant $tenant, ?int $ownerTenantUserId = null, ?string $library = null): array
    {
        return $this->assets->metrics($tenant, $ownerTenantUserId, $library);
    }

    public function recent(
        Tenant $tenant,
        int $limit = 10,
        ?int $ownerTenantUserId = null,
        ?string $library = null,
    ): Collection {
        $query = MediaAsset::query()
            ->where('tenant_id', $tenant->id)
            ->whereNull('archived_at')
            ->orderBy('created_at', 'desc')
            ->limit($limit);

        MediaLibraryRouting::applyToQuery($query, $library);

        if ($ownerTenantUserId !== null) {
            $query->where(function ($owner) use ($ownerTenantUserId): void {
                $owner->where('created_by_tenant_user_id', $ownerTenantUserId)
                    ->orWhere('uploader_id', $ownerTenantUserId);
            });
        }

        return $query->get();
    }

    public function storageUsage(
        Tenant $tenant,
        ?int $ownerTenantUserId = null,
        ?string $library = null,
    ): array {
        $query = MediaAsset::query()->where('tenant_id', $tenant->id);
        MediaLibraryRouting::applyToQuery($query, $library);

        if ($ownerTenantUserId !== null) {
            $query->where(function ($owner) use ($ownerTenantUserId): void {
                $owner->where('created_by_tenant_user_id', $ownerTenantUserId)
                    ->orWhere('uploader_id', $ownerTenantUserId);
            });
        }
        $totalBytes = $query->sum('size_bytes');

        // Media library storage is unlimited. Keep the quota response numeric
        // for existing clients while avoiding a tenant-configured byte cap.
        $maxBytes = PHP_INT_MAX;

        return [
            'used' => (int) $totalBytes,
            'remaining' => max(0, (int) $maxBytes - (int) $totalBytes),
            'total' => (int) $maxBytes,
            'usage_percent' => $maxBytes > 0 ? round(($totalBytes / $maxBytes) * 100, 2) : 0,
            'unlimited' => true,
        ];
    }

    private function duplicateName(string $name): string
    {
        $pathinfo = pathinfo($name);
        $base = $pathinfo['filename'] ?? $name;
        $ext = isset($pathinfo['extension']) ? '.'.$pathinfo['extension'] : '';

        return $base.' (copy)'.$ext;
    }

    /**
     * Determine whether the asset belongs to Bunny Storage or Bunny Stream
     * from its existing metadata. Never guess.
     */
    private function resolveProviderService(MediaAsset $asset): string
    {
        if ($asset->provider_service !== null) {
            return $asset->provider_service;
        }

        if ($asset->bunny_video_id !== null || $asset->external_id !== null) {
            return 'stream';
        }

        return 'storage';
    }

    /**
     * Delete the stored object for the asset's actual provider. Local media
     * uses LocalProvider; only Bunny assets ever reach Bunny.
     */
    private function deleteRemoteAsset(MediaAsset $asset, string $providerService): void
    {
        if ($asset->provider === 'local') {
            $this->manager->providerFor('local', 'storage')->deleteAsset($asset);

            return;
        }

        if ($asset->provider !== 'bunny') {
            // Best-effort for unknown providers: try registered provider, else skip.
            try {
                $this->manager->providerFor($asset->provider, $providerService)->deleteAsset($asset);
            } catch (\Throwable) {
            }
            return;
        }

        $start = microtime(true);

        $this->manager->providerFor($asset->provider, $providerService)
            ->deleteAsset($asset);

        $duration = round((microtime(true) - $start) * 1000, 1);

        Log::channel('bunny')->info('Bunny object deleted', [
            'asset_id' => $asset->id,
            'service' => $providerService,
            'storage_key' => $asset->bunny_storage_path ?: $asset->storage_key,
            'video_id' => $asset->bunny_video_id ?: $asset->external_id,
            'library_id' => $asset->bunny_library_id,
            'duration_ms' => $duration,
        ]);
    }

    /**
     * Mark all upload sessions of the asset as cancelled and remove their
     * staged chunks. Sessions are kept (rather than deleted) so an in-flight
     * browser upload receives the explicit UPLOAD_SESSION_CANCELLED response
     * and never auto-restarts into a brand-new asset.
     */
    private function cancelUploadSessions(MediaAsset $asset): void
    {
        $sessions = MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('media_asset_id', $asset->id)
            ->where('completed', false)
            ->get();

        if ($sessions->isEmpty()) {
            return;
        }

        $ids = $sessions->pluck('id')->all();
        MediaUploadChunk::whereIn('media_upload_session_id', $ids)->delete();

        MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->whereIn('id', $ids)
            ->update([
                'status' => 'cancelled',
                'completed' => false,
                'expires_at' => now(),
            ]);
    }

    /**
     * Clean up all related database records within a transaction.
     */
    private function cleanupRelatedRecords(MediaAsset $asset): void
    {
        MediaAssetVariant::where('media_asset_id', $asset->id)->delete();
        MediaAssetCaption::where('media_asset_id', $asset->id)->delete();
        MediaAssetUsage::where('media_asset_id', $asset->id)->delete();

        $sessionIds = MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('media_asset_id', $asset->id)
            ->pluck('id');

        if ($sessionIds->isNotEmpty()) {
            MediaUploadChunk::whereIn('media_upload_session_id', $sessionIds)->delete();
        }
    }

    private function logDeletionSuccess(MediaAsset $asset, int $tenantId): void
    {
        Log::channel('bunny')->info('Asset deleted successfully', [
            'asset_id' => $asset->id,
            'tenant_id' => $tenantId,
            'provider' => $asset->provider,
            'provider_service' => $this->resolveProviderService($asset),
            'storage_key' => $asset->bunny_storage_path ?: $asset->storage_key,
            'video_id' => $asset->bunny_video_id ?: $asset->external_id,
            'library_id' => $asset->bunny_library_id,
            'size_bytes' => $asset->size_bytes,
            'type' => $asset->type,
        ]);
    }

    private function queueRetryForFailedAsset(MediaAsset $asset, \Throwable $error): void
    {
        $isRetryable = $error instanceof BunnyServiceException
            && in_array($error->getCode(), [429, 500, 502, 503, 504, 0], true);

        if (! $isRetryable) {
            return;
        }

        // Configuration errors (expired/disabled Bunny integration, missing
        // credentials) are not transient — queuing retry jobs would only
        // pollute the queue since they can never succeed.
        if (stripos($error->getMessage(), 'not configured') !== false) {
            return;
        }

        $providerService = $this->resolveProviderService($asset);

        $this->queue->dispatchDelete([
            'asset_id' => $asset->id,
            'tenant_id' => $asset->tenant_id,
            'service' => $providerService,
            'path' => $asset->bunny_storage_path ?: $asset->storage_key,
            'video_id' => $asset->bunny_video_id ?: $asset->external_id,
            'delay' => 60,
        ]);
    }

    private function dispatchUsageRecalculation(Tenant $tenant): void
    {
        try {
            $this->queue->dispatchUsageSync([
                'tenant_id' => $tenant->id,
            ]);
        } catch (\Throwable $e) {
            Log::channel('bunny')->warning('Failed to dispatch usage recalculation', [
                'tenant_id' => $tenant->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
