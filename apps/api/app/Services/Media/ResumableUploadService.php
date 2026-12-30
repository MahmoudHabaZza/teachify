<?php

namespace App\Services\Media;

use App\Exceptions\UploadSessionCancelledException;
use App\Exceptions\UploadSessionGoneException;
use App\Models\MediaAsset;
use App\Models\MediaUploadChunk;
use App\Models\MediaUploadSession;
use App\Models\Scopes\TenantScope;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Services\Media\Providers\BunnyStorageProvider;
use App\Services\Media\Providers\BunnyStreamProvider;
use App\Services\Media\Providers\LocalProvider;
use GuzzleHttp\Client as GuzzleClient;
use GuzzleHttp\Exception\GuzzleException;
use GuzzleHttp\Exception\RequestException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use App\Services\Bunny\BunnyCacheService;
use App\Services\Bunny\Contracts\BunnyStreamInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * Backend transport for the resumable multipart upload pipeline.
 *
 * The browser chunk engine computes SHA-256 digests per chunk (off the main
 * thread) and streams them to this service. We store each chunk in a
 * tenant-scoped temporary disk, verify its checksum, record completion in the
 * session bitmap, and — on finalize — assemble the chunks in order (streaming,
 * never loading the whole file into memory), verify the combined digest, then
 * deliver the bytes to the correct destination: the tenant's own disk for the
 * media library, Bunny Stream for the video library.
 */
class ResumableUploadService
{
    private const CHUNK_READ_BYTES = 65536;

    public function __construct(
        private readonly BunnyIntegrationService $bunny,
        private readonly LocalUploadService $local,
        private readonly MediaManager $manager,
        private readonly BunnyCacheService $cache,
        private readonly MediaStorage $storage,
    ) {
    }

    /**
     * Create a resumable upload session (asset + session reservation) and return
     * the backend transport descriptor the client engine should target.
     *
     * @param array<string, mixed> $data
     * @return array{session: MediaUploadSession, asset: MediaAsset, intent: array<string, mixed>}
     */
    public function createResumableIntent(
        Tenant $tenant,
        TenantUser $uploader,
        array $data,
        string $service = 'storage',
    ): array {
        // Videos are reserved through Bunny Stream. Every other asset type is
        // reserved through the local provider and written to the tenant's disk
        // on finalize; Bunny Storage is never used for the media library.
        $result = $service === 'stream'
            ? $this->bunny->createUploadIntent($tenant, $uploader, $data, $service)
            : $this->local->createUploadIntent($tenant, $uploader, $data);

        /** @var MediaUploadSession $session */
        $session = $result['session'];

        $session->forceFill([
            'upload_id' => $data['upload_id'] ?? null,
            'file_name' => $data['original_filename'] ?? null,
            'mime_type' => $data['mime_type'] ?? null,
            'size' => (int) ($data['size_bytes'] ?? 0),
            'storage_zone' => $service === 'stream' ? $this->resolveStorageZone($tenant, $service) : null,
            'total_chunks' => (int) ($data['total_chunks'] ?? 0),
            'uploaded_chunks' => [],
            'completed' => false,
            'status' => 'active',
            // 24h by default (configurable) instead of the old 120-minute
            // deadline that killed multi-hour large-video uploads halfway.
            'expires_at' => now()->addMinutes($this->sessionTtlMinutes()),
        ])->save();

        $intent = [
            'upload_url' => "media-library/upload/resumable/{$session->id}/chunk",
            'upload_method' => 'PUT',
            'headers' => [],
            'session_id' => $session->id,
            'total_chunks' => $session->total_chunks,
            'expires_at' => $session->expires_at?->toISOString(),
        ];

        return [
            'session' => $session->fresh(),
            'asset' => $result['asset'],
            'intent' => $intent,
        ];
    }

    /**
     * Receive a single chunk: validate session/order/checksum, persist the
     * chunk to the temporary disk and return the uploaded-chunk bitmap.
     *
     * @return array<string, mixed>
     */
    public function receiveChunk(Request $request, MediaUploadSession $session): array
    {
        $this->assertAccessible($session);

        if ($session->completed) {
            throw ValidationException::withMessages([
                'session' => ['This upload session has already been finalized.'],
            ]);
        }

        $chunkIndex = $this->parseChunkIndex($request->header('X-Chunk-Index'));
        $clientHash = (string) $request->header('X-Chunk-Hash', '');
        $contentRange = $this->parseContentRange((string) $request->header('Content-Range', ''));

        // Validate chunk order / bounds against the reserved session.
        if ($session->total_chunks > 0 && ($chunkIndex < 0 || $chunkIndex >= $session->total_chunks)) {
            throw ValidationException::withMessages([
                'chunk_index' => ["Chunk index {$chunkIndex} is out of range for this session."],
            ]);
        }

        if ($contentRange !== null) {
            if ($session->size > 0 && $contentRange['total'] !== $session->size) {
                throw ValidationException::withMessages([
                    'content_range' => ['Content-Range total does not match the session file size.'],
                ]);
            }
        }

        if ($clientHash === '') {
            throw ValidationException::withMessages([
                'chunk_hash' => ['A SHA-256 chunk checksum is required.'],
            ]);
        }

        $absPath = $this->chunkPath($session, $chunkIndex);
        File::ensureDirectoryExists(dirname($absPath));

        $computedHash = $this->streamInputToTemp($absPath, $request->getContent(true));
        $receivedBytes = filesize($absPath);

        if ($receivedBytes === false || $receivedBytes === 0) {
            File::delete($absPath);
            throw ValidationException::withMessages([
                'chunk' => ['Chunk body was empty.'],
            ]);
        }

        if ($contentRange !== null && $receivedBytes !== $contentRange['length']) {
            File::delete($absPath);
            throw ValidationException::withMessages([
                'chunk' => ['Received byte count does not match the Content-Range length.'],
            ]);
        }

        // Checksum validation (constant-time compare).
        if (! hash_equals(strtolower($computedHash), strtolower($clientHash))) {
            File::delete($absPath);
            throw ValidationException::withMessages([
                'chunk_hash' => ['Chunk checksum validation failed.'],
            ]);
        }

        // Persist within a transaction that retries transient MySQL deadlocks /
        // lock-wait timeouts (which can occur when parallel chunks contend on the
        // session row while the scheduled Bunny-sync job is hammering the DB).
        // Laravel only re-runs the callback when it detects a deadlock or a
        // lock-timeout QueryException, so the retry is safe and bounded.
        //
        // The single source of truth for "which chunks are uploaded" is the
        // per-chunk row written below (finalize/resume both read from it). The
        // session's `uploaded_chunks` JSON column is NOT touched here: with
        // parallel chunk PUTs a read-modify-write of that column causes lost
        // updates and row-lock contention on the shared session row, which made
        // large uploads stall/fail. We only bump `updated_at`/`status` so the
        // GC never reclaims an in-progress session.
        DB::transaction(function () use ($session, $chunkIndex, $computedHash, $absPath, $contentRange, $receivedBytes) {
            $relative = $this->chunkRelativePath($session, $chunkIndex);
            $offset = $contentRange['start'] ?? 0;

            MediaUploadChunk::updateOrCreate(
                [
                    'media_upload_session_id' => $session->id,
                    'chunk_index' => $chunkIndex,
                ],
                [
                    'chunk_hash' => $computedHash,
                    'status' => 'uploaded',
                    'byte_offset' => $offset,
                    'byte_length' => $receivedBytes,
                    'temp_path' => $relative,
                ],
            );

            // Lightweight touch of the session row (no JSON read-modify-write).
            // Renewing expires_at on every confirmed chunk gives the client a
            // SLIDING window: an upload that is still making progress can run
            // for as long as it needs, while an abandoned one is still reclaimed
            // by the GC once it goes idle.
            MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
                ->where('id', $session->id)
                ->update([
                    'status' => 'active',
                    'expires_at' => now()->addMinutes($this->sessionTtlMinutes()),
                    'updated_at' => now(),
                ]);
        }, 4);

        $session->refresh();

        // Authoritative bitmap derived from the chunk rows (parallel-safe).
        $uploaded = $session->chunks()
            ->where('status', 'uploaded')
            ->orderBy('chunk_index')
            ->pluck('chunk_index')
            ->all();

        return [
            'ok' => true,
            'chunk_index' => $chunkIndex,
            'received_bytes' => $receivedBytes,
            'uploaded_chunks' => $uploaded,
            'expires_at' => $session->expires_at?->toISOString(),
        ];
    }

    /**
     * Return the uploaded-chunk bitmap plus the next missing chunk so a client
     * can resume by uploading only what is missing.
     *
     * @return array<string, mixed>
     */
    public function resume(MediaUploadSession $session): array
    {
        $this->assertOwnership($session);

        // Resume is itself proof of activity: renew a still-present session even
        // if its old TTL elapsed, so a refresh/close/reopen can continue from
        // the exact chunk bitmap instead of starting a 700 MB upload over.
        // If the GC already purged it, route-model binding returns 404 and the
        // client creates a fresh session automatically.
        $this->renewSession($session);

        // Use the actual chunk records from the database for the authoritative
        // bitmap, not the session's potentially stale uploaded_chunks column.
        // Parallel chunk uploads can cause lost updates on the JSON bitmap,
        // but the individual chunk rows are always correct.
        $total = $session->total_chunks;
        $uploaded = $session->chunks()
            ->where('status', 'uploaded')
            ->pluck('chunk_index')
            ->sort()
            ->values()
            ->all();

        $remaining = [];
        $nextChunk = null;
        for ($i = 0; $i < $total; $i += 1) {
            if (! in_array($i, $uploaded, true)) {
                $remaining[] = $i;
                if ($nextChunk === null) {
                    $nextChunk = $i;
                }
            }
        }

        return [
            'session_id' => $session->id,
            'completed_chunks' => $uploaded,
            'remaining_chunks' => $remaining,
            'next_chunk' => $nextChunk,
            'total_chunks' => $total,
            'completed' => $session->completed,
            'expires_at' => $session->expires_at?->toISOString(),
        ];
    }

    /**
     * Finalize: verify completeness + combined digest, assemble chunks in order
     * (streaming), deliver the file to its library (local disk for media,
     * Bunny Stream for videos), then purge temp artifacts.
     *
     * @return array{session: MediaUploadSession, asset: MediaAsset|null}
     */
    public function finalize(Request $request, MediaUploadSession $session): array
    {
        $this->assertOwnership($session);

        if ($session->completed) {
            // Idempotent: a repeated finalize returns the already-finalized asset.
            return [
                'session' => $session,
                'asset' => $session->asset,
            ];
        }

        // All chunks are already on disk at this point; never throw away a
        // multi-hour upload just because finalize arrived after the old TTL.
        $this->renewSession($session);

        $total = $session->total_chunks;
        $chunks = $session->chunks()->orderBy('chunk_index')->get();

        // Use the actual chunk records from the database rather than the
        // session's uploaded_chunks bitmap. The bitmap is prone to lost
        // updates under parallel chunk uploads (race condition), but the
        // individual chunk rows are always stored correctly (unique constraint
        // + row-level locking in receiveChunk).
        if ($total <= 0 || $chunks->count() < $total) {
            $uploadedIndices = $chunks->pluck('chunk_index')->all();
            $missing = [];
            for ($i = 0; $i < $total; $i += 1) {
                if (! in_array($i, $uploadedIndices, true)) {
                    $missing[] = $i;
                }
            }
            throw ValidationException::withMessages([
                'chunks' => ['Upload is incomplete. Missing chunks: '.implode(', ', $missing)],
            ]);
        }

        // Verify offsets are contiguous (starting at 0) and cover the full file.
        $expectedOffset = 0;
        $size = $session->size;
        foreach ($chunks as $chunk) {
            if ($chunk->byte_offset !== $expectedOffset) {
                throw ValidationException::withMessages([
                    'chunks' => ['Chunk offsets are not contiguous; the upload cannot be assembled.'],
                ]);
            }
            $expectedOffset += $chunk->byte_length;
        }
        if ($size > 0 && $expectedOffset !== $size) {
            throw ValidationException::withMessages([
                'chunks' => ['Assembled size does not match the declared file size.'],
            ]);
        }

        // Verify the combined digest matches the client-provided file hash.
        $orderedHashes = $chunks
            ->sortBy('chunk_index')
            ->map(fn (MediaUploadChunk $c) => strtolower((string) $c->chunk_hash))
            ->values()
            ->all();
        $combined = hash('sha256', implode('', $orderedHashes));

        $fileHash = $request->input('file_hash') ?? $request->input('checksum');
        if ($fileHash && ! hash_equals($combined, strtolower((string) $fileHash))) {
            throw ValidationException::withMessages([
                'checksum' => ['Final file checksum verification failed.'],
            ]);
        }

        // Duplicate detection: if an existing active asset for this tenant AND
        // destination has the same SHA-256 checksum, reuse it instead of
        // assembling + pushing. Never reuse a Bunny video for a local file.
        $effectiveHash = $fileHash ? strtolower((string) $fileHash) : $combined;
        $duplicateQuery = MediaAsset::query()
            ->where('tenant_id', $session->tenant_id)
            ->where('checksum', $effectiveHash)
            ->where('status', 'ready')
            ->whereNull('deleted_at')
            ->where('provider', $session->provider)
            ->where('provider_service', $session->provider_service)
            ->whereNull('archived_at');

        if ($session->asset) {
            // A byte-identical file in another folder (or with another
            // visibility/name) is not the same library entry — never repoint
            // this upload at it and delete the newly reserved asset.
            $duplicateQuery
                ->where('type', $session->asset->type)
                ->where('folder_id', $session->asset->folder_id)
                ->where('visibility', $session->asset->visibility)
                ->where('original_filename', $session->asset->original_filename);
        }

        $existingAsset = $duplicateQuery->first();

        if ($existingAsset) {
            $this->purgeTemporaryArtifacts($session);

            // The duplicate detection matched an existing ready asset. We return
            // that asset to the client, so the freshly-created asset for THIS
            // session is an orphan. Repoint the session to the surviving asset
            // and remove the orphan so it does not linger as a stuck "uploading"
            // record in the user's library.
            $orphan = $session->asset;
            $session->forceFill([
                'status' => 'completed',
                'completed' => true,
                'final_file_hash' => $effectiveHash,
                'expires_at' => null,
                'media_asset_id' => $existingAsset->id,
            ])->save();

            if ($orphan && $orphan->id !== $existingAsset->id) {
                $orphan->forceDelete();
            }

            return [
                'session' => $session->fresh(),
                'asset' => $existingAsset,
            ];
        }

        $assembledAbs = $this->assembledPath($session);
        File::ensureDirectoryExists(dirname($assembledAbs));

        // Stream chunks into the assembled file — never load the whole file.
        $out = fopen($assembledAbs, 'wb');
        if ($out === false) {
            throw new RuntimeException('Unable to open the assembly file for writing.');
        }
        try {
            foreach ($chunks as $chunk) {
                $in = fopen(Storage::disk('uploads')->path($chunk->temp_path), 'rb');
                if ($in === false) {
                    throw new RuntimeException("Missing temporary chunk #{$chunk->chunk_index}.");
                }
                stream_copy_to_stream($in, $out, $chunk->byte_length);
                fclose($in);
            }
        } finally {
            fclose($out);
        }

        if ($session->provider_service === 'stream') {
            // Client metadata is not proof of content: a PNG renamed to .mp4
            // would otherwise be sent to Bunny Stream. Inspect the assembled
            // bytes first; only a generic (unknown) MIME falls back to the
            // already-validated intent metadata.
            $detectedMime = self::detectFileMime($assembledAbs);
            if ($detectedMime !== null
                && ! self::isGenericMime($detectedMime)
                && ! str_starts_with($detectedMime, 'video/')) {
                $this->purgeTemporaryArtifacts($session, $assembledAbs);

                throw ValidationException::withMessages([
                    'file' => ['Only video files can be uploaded to the video library.'],
                ]);
            }
        }

        if ($session->provider === 'local') {
            // Non-video bytes never leave this machine. Stream the assembled
            // file straight onto the configured media disk.
            $asset = $this->pushToLocal($session, $assembledAbs, $effectiveHash);
            $this->purgeTemporaryArtifacts($session, $assembledAbs);
        } elseif ($session->provider_service === 'stream') {
            // Reserve the Bunny Stream video object (deterministic guid) and hand
            // the (potentially long) byte upload off to a queue worker. Doing
            // the upload inside this HTTP request would exceed nginx/fastcgi
            // timeouts on larger videos and abort before the asset is updated.
            $this->ensureStreamVideoExists($session);

            $asset = $session->asset;
            if ($asset) {
                $asset->forceFill([
                    'status' => 'uploading',
                    'processing_status' => 'processing',
                    'processing_progress' => 0,
                    'cdn_url' => $asset->cdn_url,
                ])->save();
                $asset->refresh();
            }

            \App\Services\Media\Jobs\PushResumableToBunnyJob::dispatch($session->id, $session->tenant_id);
        } elseif (($session->provider ?? 'local') === 'local' || $session->provider_service === 'storage') {
            try {
                $asset = $this->storeLocally($session, $assembledAbs, $fileHash ? strtolower((string) $fileHash) : $combined);
            } catch (\Throwable $e) {
                throw $e;
            }

            $this->purgeTemporaryArtifacts($session, $assembledAbs);
        } else {
            try {
                $asset = $this->pushToBunny($session, $assembledAbs);
            } catch (\Throwable $e) {
                // Keep the assembled file and chunk artifacts so the caller can
                // retry finalize. purgeTemporaryArtifacts runs only on success.
                throw $e;
            }

            $this->purgeTemporaryArtifacts($session, $assembledAbs);
        }

        // Mark the upload session finalized. For stream the asset bytes are
        // still being pushed by the background job, which marks the session
        // completed once they reach Bunny.
        $session->forceFill([
            'status' => 'completed',
            'completed' => $session->provider !== 'bunny' || $session->provider_service !== 'stream',
            'final_file_hash' => $effectiveHash,
            'expires_at' => null,
        ])->save();

        // Only Bunny-backed assets need the Bunny usage caches invalidated.
        if ($session->provider === 'bunny') {
            try {
                $this->cache->invalidateUsage();
                $this->cache->invalidateStorage();
            } catch (\Throwable) {
                // Cache invalidation failure is non-fatal.
            }
        }

        return [
            'session' => $session->fresh(),
            'asset' => $asset,
        ];
    }

    /**
     * Backward-compatible finalize entry point for sessions created by the older
     * local-storage flow. New sessions reserve their storage key up front and go
     * straight through pushToLocal, which is the single local write path.
     */
    public function storeLocally(MediaUploadSession $session, string $assembledAbs, string $fileHash): ?MediaAsset
    {
        $asset = $session->asset;
        if (! $asset) {
            return null;
        }

        if (! $asset->storage_key) {
            $storageKey = "tenants/{$session->tenant_id}/media/{$session->id}/"
                .basename($session->file_name ?: 'upload');
            $asset->forceFill([
                'provider' => 'local',
                'provider_service' => 'storage',
                'storage_key' => $storageKey,
                'bunny_storage_path' => null,
            ])->save();
        }

        return $this->pushToLocal($session, $assembledAbs, $fileHash);
    }

    /**
     * Write an assembled non-video upload to the tenant's own storage disk.
     * This method intentionally has no Bunny client dependency.
     */
    private function pushToLocal(MediaUploadSession $session, string $assembledAbs, string $checksum): ?MediaAsset
    {
        $asset = $session->asset;
        if (! $asset) {
            throw new RuntimeException('The local upload session has no media asset.');
        }

        $storageKey = $asset->storage_key;
        if (! $storageKey) {
            throw new RuntimeException('The local media asset has no storage key.');
        }

        if (MediaLibraryRouting::isVideoCandidate(
            (string) $asset->type,
            $asset->mime_type,
            (string) ($asset->original_filename ?? ''),
        ) || self::fileMimeIsVideo($assembledAbs)) {
            throw ValidationException::withMessages([
                'library' => ['Videos must be uploaded through the video library.'],
            ]);
        }

        $handle = fopen($assembledAbs, 'rb');
        if ($handle === false) {
            throw new RuntimeException('Unable to read the assembled upload.');
        }

        $visibility = $asset->visibility === 'private' ? 'private' : 'public';

        try {
            $written = $this->storage->putStream($storageKey, $handle, $visibility);
        } finally {
            if (is_resource($handle)) {
                fclose($handle);
            }
        }

        if (! $written) {
            throw new RuntimeException('Unable to write the assembled upload to local storage.');
        }

        /** @var LocalProvider $provider */
        $provider = $this->manager->providerFor('local', 'storage');
        $url = $provider->createSignedReadUrl($asset)['url'] ?? null;

        $asset->forceFill([
            'status' => 'ready',
            'processing_status' => 'ready',
            'processing_progress' => 100,
            'size_bytes' => $session->size,
            'checksum' => $checksum,
            'cdn_url' => $url ?? $asset->cdn_url,
        ])->save();

        return $asset->refresh();
    }

    private static function detectFileMime(string $path): ?string
    {
        if (! function_exists('finfo_open')) {
            return null;
        }

        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo === false) {
            return null;
        }

        $mime = finfo_file($finfo, $path) ?: null;
        finfo_close($finfo);

        return $mime === null ? null : strtolower(trim($mime));
    }

    /** MIME values that carry no reliable media-type signal. */
    private static function isGenericMime(?string $mime): bool
    {
        if ($mime === null) {
            return true;
        }

        return in_array($mime, [
            '',
            'application/octet-stream',
            'binary/octet-stream',
            'application/binary',
            'application/x-empty',
        ], true);
    }

    private static function fileMimeIsVideo(string $path): bool
    {
        $mime = self::detectFileMime($path);

        return $mime !== null && str_starts_with($mime, 'video/');
    }

    /**
     * Push the assembled file to Bunny using the provider's own intent (URL +
     * AccessKey), streaming the body so large files never hit memory.
     */
    public function pushToBunny(MediaUploadSession $session, string $assembledAbs): ?MediaAsset
    {
        $this->assertNotCancelled($session);

        $provider = $this->manager->providerFor($session->provider, $session->provider_service);

        // Bunny Stream requires the video object to exist in the library before
        // its bytes can be uploaded (PUT /videos/{guid} returns 404 otherwise).
        // Create it now, reusing the deterministic guid already reserved on the
        // asset so retries stay idempotent.
        if ($session->provider_service === 'stream' && $provider instanceof BunnyStreamProvider) {
            $this->ensureStreamVideoExists($session);
        }

        $intent = $provider->createUploadIntent($session);

        $url = $intent['upload_url'] ?? null;
        if (! $url || ! str_starts_with((string) $url, 'http')) {
            throw new RuntimeException('Bunny upload URL is invalid.');
        }

        $headers = $intent['headers'] ?? [];
        $headers['Content-Type'] = $session->mime_type ?: 'application/octet-stream';

        // Bunny's Stream upload endpoint does not consume a chunked request body
        // on PUT. Without an explicit Content-Length, Guzzle/curl sends the file
        // as a chunked transfer and Bunny stores 0 bytes, leaving the video stuck
        // in "Processing" forever. Pinning the length forces a fixed-length body
        // so the bytes actually reach Bunny.
        // Guzzle 7.9+ validates request options strictly: header values must be
        // strings (or arrays of strings), so an int Content-Length is rejected
        // before the PUT is even attempted. Cast to string to keep the fixed
        // length body (required by Bunny Stream) intact.
        $headers['Content-Length'] = (string) filesize($assembledAbs);

        $maxRetries = 3;
        $lastException = null;
        $lastBody = null;

        for ($attempt = 1; $attempt <= $maxRetries; $attempt++) {
            try {
                $client = new GuzzleClient([
                    // A 700 MB file can take well over 10 minutes to reach
                    // Bunny from a slow server. Keep the per-attempt window
                    // generous and bounded by the queue job's timeout.
                    'timeout' => max(600, (int) config('media.resumable_bunny_push_timeout_seconds', 1800)),
                    'connect_timeout' => 30,
                    'retry' => false,
                ]);
                $response = $client->put($url, [
                    'headers' => $headers,
                    'body' => fopen($assembledAbs, 'r'),
                ]);

                if ($response->getStatusCode() < 200 || $response->getStatusCode() >= 300) {
                    $lastBody = (string) $response->getBody();
                    throw new RuntimeException("Bunny rejected the upload (HTTP {$response->getStatusCode()}).");
                }

                $lastException = null;
                break;
            } catch (GuzzleException $e) {
                $lastException = $e;

                // Bunny returns 400 "The video has already been uploaded" when the
                // bytes were delivered on a previous attempt (e.g. a retried job or
                // a duplicate finalize). That is not a failure: the content is
                // present and Bunny will transcode it, so treat it as success
                // instead of thrashing through the retry budget and failing the job.
                if ($e instanceof RequestException && $e->getResponse()) {
                    $body = (string) $e->getResponse()->getBody();
                    if (stripos($body, 'already been uploaded') !== false
                        || stripos($body, 'already uploaded') !== false) {
                        Log::info('media: bunny reports video already uploaded; treating push as success', [
                            'session_id' => $session->id,
                            'attempt' => $attempt,
                        ]);
                        $lastException = null;
                        break;
                    }
                }

                if ($attempt < $maxRetries) {
                    $delay = min(30, 2 * pow(2, $attempt - 1));
                    sleep($delay);
                }
            }
        }

        if ($lastException !== null) {
            // Keep the assembled file + chunk artifacts so the caller can retry
            // finalize. Log the real Bunny response so the failure is diagnosable
            // instead of surfacing as an opaque "Server Error".
            Log::error('media: resumable finalize Bunny push failed', [
                'session_id' => $session->id,
                'provider_service' => $session->provider_service,
                'bunny_response' => $lastBody,
                'error' => $lastException->getMessage(),
            ]);
            throw new RuntimeException(
                "Failed to upload to Bunny after {$maxRetries} attempts: {$lastException->getMessage()}",
            );
        }

        $asset = $session->asset;
        if ($asset) {
            $cdnUrl = null;
            if ($session->provider_service === 'storage' && $provider instanceof BunnyStorageProvider) {
                $cdnUrl = $provider->createSignedReadUrl($asset)['url'] ?? null;
            }

            $update = [
                'status' => 'ready',
                'processing_status' => 'ready',
                'processing_progress' => 100,
                'size_bytes' => $session->size,
                'checksum' => $session->final_file_hash,
                'cdn_url' => $cdnUrl ?? $asset->cdn_url,
            ];

            // For Bunny Stream the upload is only the first step: the video must
            // still be transcoded and is marked ready by the Bunny webhook. Leaving
            // it as "ready" here would make the UI show a playable asset before it
            // actually is. Mirror the BunnyStreamService lifecycle instead.
            if ($session->provider_service === 'stream') {
                $update['status'] = 'uploading';
                $update['processing_status'] = 'processing';
                $update['processing_progress'] = 0;
                $update['cdn_url'] = $asset->cdn_url;
            }

            $asset->forceFill($update)->save();

            if ($session->provider_service === 'stream') {
                $libraryId = $intent['library_id'] ?? null;
                if ($libraryId && empty($asset->bunny_library_id)) {
                    $asset->forceFill(['bunny_library_id' => $libraryId])->save();
                }
            }

            $asset->refresh();
        }

        return $asset;
    }

    /**
     * Ensure a Bunny Stream video object exists for this session before its
     * bytes are uploaded. Bunny's upload endpoint (PUT /videos/{guid}) only
     * accepts an existing video; uploading to a never-created guid returns 404.
     *
     * We reuse the deterministic guid already reserved on the asset so that a
     * retried finalize targets the same video and never creates duplicates.
     */
    private function ensureStreamVideoExists(MediaUploadSession $session): void
    {
        $this->assertNotCancelled($session);

        $asset = $session->asset;
        if (! $asset) {
            return;
        }

        $stream = app(BunnyStreamInterface::class);
        $guid = $asset->external_id ?: (string) Str::uuid();
        $title = $session->file_name ?: ($asset->title ?? 'Untitled Video');

        // The asset may already carry a reserved guid (set when the asset record
        // was created in BunnyIntegrationService::createUploadIntent) that has NOT
        // yet been turned into a real Bunny video object. Bunny's byte-upload
        // endpoint (PUT /videos/{guid}) only accepts an existing video, so a guid
        // that was reserved but never created makes the upload PUT fail with
        // 404 "Video Not Found". Always verify the video exists on Bunny and
        // create it (with this exact guid) when it does not, regardless of whether
        // external_id was pre-reserved.
        $exists = false;
        try {
            // A 404 here means the video was never created (or was deleted).
            $stream->getVideoStatus($guid);
            $exists = true;
        } catch (\Throwable) {
            $exists = false;
        }

        if (! $exists) {
            $created = $stream->createVideo($title, [
                'video_id' => $guid,
                'collection_id' => $asset->metadata['collection'] ?? null,
            ]);
            $guid = $created['video_id'] ?? $created['guid'] ?? $guid;
        }

        // Persist the (possibly freshly created) guid back onto the asset so the
        // upload URL built later by createUploadIntent() targets the right video.
        if ($asset->external_id !== $guid || $asset->bunny_video_id !== $guid) {
            $asset->forceFill([
                'external_id' => $guid,
                'bunny_video_id' => $guid,
            ])->save();
            $session->load('asset');
        }
    }

    /**
     * Permanently cancel an in-flight upload session so no further chunks,
     * finalize calls, or queued Bunny pushes can resurrect it.
     */
    public function cancelSession(MediaUploadSession $session): void
    {
        $this->assertOwnership($session);

        DB::transaction(function () use ($session): void {
            $locked = MediaUploadSession::withoutGlobalScope(TenantScope::class)
                ->whereKey($session->id)
                ->lockForUpdate()
                ->first();

            if (! $locked || $locked->completed) {
                return;
            }

            $this->purgeTemporaryArtifacts($locked);

            $locked->forceFill([
                'status' => 'cancelled',
                'completed' => false,
                'expires_at' => now(),
            ])->save();
        });
    }

    /* ------------------------------------------------------------------ *
     * Garbage collection
     * ------------------------------------------------------------------ */

    /**
     * Remove expired / abandoned sessions and their temporary artifacts.
     *
     * @return int Number of sessions purged.
     */
    public function garbageCollect(int $sessionGraceMinutes = 1440, int $stuckChunkMinutes = 1440): int
    {
        $purged = 0;
        $sessionGraceMinutes = max(60, $sessionGraceMinutes);
        $stuckChunkMinutes = max(60, $stuckChunkMinutes);

        $expired = MediaUploadSession::query()
            ->withoutGlobalScope(TenantScope::class)
            ->where('completed', false)
            ->whereIn('status', ['draft', 'active', 'paused', 'failed', 'cancelled'])
            ->where(function ($q) use ($sessionGraceMinutes) {
                $q->where('expires_at', '<', now())
                    ->orWhere('updated_at', '<', now()->subMinutes($sessionGraceMinutes));
            })
            ->get();

        foreach ($expired as $session) {
            $this->purgeSession($session);
            $purged += 1;
        }

        // A session whose *last confirmed chunk* is old is abandoned, but a
        // session that is still receiving chunks must never be purged. The old
        // per-chunk check deleted healthy sessions whose first chunks were more
        // than 3 hours old — exactly the large-video case. Use session-level
        // inactivity instead.
        $stuck = MediaUploadSession::query()
            ->withoutGlobalScope(TenantScope::class)
            ->where('completed', false)
            ->whereIn('status', ['draft', 'active', 'paused', 'failed', 'cancelled'])
            ->where('updated_at', '<', now()->subMinutes($stuckChunkMinutes))
            ->whereDoesntHave('chunks', function ($q) use ($stuckChunkMinutes) {
                $q->where('updated_at', '>=', now()->subMinutes($stuckChunkMinutes));
            })
            ->get();

        foreach ($stuck as $session) {
            $this->purgeSession($session);
            $purged += 1;
        }

        $this->purgeOrphanDirectories();

        return $purged;
    }

    /**
     * Delete temporary chunk files and the assembled file for a session without
     * touching the session or asset records. Used after a successful finalize
     * (and in the cleanup path when Bunny rejects the push).
     */
    public function purgeTemporaryArtifacts(MediaUploadSession $session, ?string $assembledAbs = null): void
    {
        foreach ($session->chunks as $chunk) {
            if ($chunk->temp_path) {
                Storage::disk('uploads')->delete($chunk->temp_path);
            }
        }

        $session->chunks()->delete();

        if ($assembledAbs) {
            File::delete($assembledAbs);
        }

        $dir = Storage::disk('uploads')->path("{$session->tenant_id}/{$session->id}");
        if (is_dir($dir)) {
            File::deleteDirectory($dir);
        }
    }

    public function purgeSession(MediaUploadSession $session): void
    {
        foreach ($session->chunks as $chunk) {
            if ($chunk->temp_path) {
                Storage::disk('uploads')->delete($chunk->temp_path);
            }
        }

        $assembledAbs = $this->assembledPath($session);
        File::delete($assembledAbs);

        $session->chunks()->delete();

        // Abandoned uploads leave an empty placeholder asset behind. Load the
        // asset outside the tenant scope — the GC command runs without tenant
        // context, and the scope would call currentTenant() and crash.
        $asset = MediaAsset::query()
            ->withoutGlobalScope(TenantScope::class)
            ->find($session->media_asset_id);

        if (! $session->completed && $asset) {
            $asset->delete();
        }

        $session->delete();
    }

    private function purgeOrphanDirectories(): void
    {
        $root = Storage::disk('uploads')->path('');

        // The web server (www-data) creates this tree with restricted
        // permissions; a CLI scheduler without read access must not crash
        // the whole run. Skip anything we cannot enumerate.
        try {
            if (! is_dir($root)) {
                return;
            }

            foreach (File::directories($root) as $tenantDir) {
                foreach (File::directories($tenantDir) as $sessionDir) {
                    $sessionId = (int) basename($sessionDir);
                    if ($sessionId > 0 && ! MediaUploadSession::query()
                        ->withoutGlobalScope(TenantScope::class)
                        ->where('id', $sessionId)
                        ->exists()) {
                        File::deleteDirectory($sessionDir);
                    }
                }
            }
        } catch (\Throwable $e) {
            // Best-effort cleanup: report and continue so scheduled runs
            // never fail because the uploads tree is unreadable.
            Log::warning('media:gc orphan-directory scan skipped', [
                'root' => $root,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /* ------------------------------------------------------------------ *
     * Helpers
     * ------------------------------------------------------------------ */

    /**
     * @throws \Illuminate\Auth\Access\AuthorizationException
     */
    private function assertOwnership(MediaUploadSession $session): void
    {
        $tenant = currentTenant();
        $user = currentTenantUser();

        if ($session->tenant_id !== $tenant->id) {
            abort(404, 'Upload session not found.');
        }

        if ($user && $session->created_by_tenant_user_id !== null
            && $session->created_by_tenant_user_id !== $user->id) {
            abort(403, 'You do not own this upload session.');
        }

        $this->assertNotCancelled($session);
    }

    /**
     * A cancelled session (or one whose asset was deleted) must never receive
     * another chunk, be resumed, or be finalized — and must never spawn a new
     * upload session on the client.
     */
    public function assertNotCancelled(MediaUploadSession $session): void
    {
        if ($session->status === 'cancelled') {
            throw new UploadSessionCancelledException();
        }

        if ($session->media_asset_id !== null) {
            $asset = MediaAsset::withoutGlobalScope(TenantScope::class)
                ->withTrashed()
                ->whereKey($session->media_asset_id)
                ->first(['id', 'deleted_at']);

            if (! $asset || $asset->trashed()) {
                throw new UploadSessionCancelledException();
            }
        }
    }

    /**
     * A chunk PUT / finalize against an expired session can never be completed:
     * the GC may already have removed its staged bytes. Return a machine-readable
     * 410 so the client starts a fresh session instead of retrying a dead one
     * until it fails at 50%.
     */
    private function assertAccessible(MediaUploadSession $session): void
    {
        $this->assertOwnership($session);

        if ($session->isExpired() && ! $session->completed) {
            throw new UploadSessionGoneException('This upload session has expired. Please start a new upload.');
        }
    }

    /** Extend the sliding TTL for a session that is still being used. */
    private function renewSession(MediaUploadSession $session): void
    {
        if ($session->completed) {
            return;
        }

        $now = now();
        MediaUploadSession::withoutGlobalScope(TenantScope::class)
            ->where('id', $session->id)
            ->update([
                'expires_at' => $now->copy()->addMinutes($this->sessionTtlMinutes()),
                'updated_at' => $now,
            ]);

        $session->forceFill([
            'expires_at' => $now->copy()->addMinutes($this->sessionTtlMinutes()),
            'updated_at' => $now,
        ]);
    }

    private function sessionTtlMinutes(): int
    {
        return max(60, (int) config('media.resumable_session_ttl_minutes', 1440));
    }

    private function resolveStorageZone(Tenant $tenant, string $service): ?string
    {
        $integration = \App\Models\TenantIntegration::query()
            ->where('tenant_id', $tenant->id)
            ->where('provider', 'bunny')
            ->where('service', $service)
            ->whereIn('status', ['pending', 'active'])
            ->first();

        if (! $integration) {
            return null;
        }

        $config = $integration->config ?? [];

        return $config['zone'] ?? $config['storage_zone_name'] ?? $config['library_id'] ?? null;
    }

    private function streamInputToTemp(string $absPath, $in): string
    {
        if (! is_resource($in)) {
            throw new RuntimeException('Unable to read the chunk body.');
        }

        $out = fopen($absPath, 'wb');
        if ($out === false) {
            fclose($in);
            throw new RuntimeException('Unable to write the chunk to temporary storage.');
        }

        $ctx = hash_init('sha256');
        try {
            while (! feof($in)) {
                $buf = fread($in, self::CHUNK_READ_BYTES);
                if ($buf === '' || $buf === false) {
                    break;
                }
                hash_update($ctx, $buf);
                fwrite($out, $buf);
            }
        } finally {
            fclose($in);
            fclose($out);
        }

        return hash_final($ctx);
    }

    private function chunkRelativePath(MediaUploadSession $session, int $chunkIndex): string
    {
        return "{$session->tenant_id}/{$session->id}/chunks/{$chunkIndex}.part";
    }

    private function chunkPath(MediaUploadSession $session, int $chunkIndex): string
    {
        return Storage::disk('uploads')->path($this->chunkRelativePath($session, $chunkIndex));
    }

    private function assembledPath(MediaUploadSession $session): string
    {
        return Storage::disk('uploads')->path("{$session->tenant_id}/{$session->id}/assembled");
    }

    /**
     * Public accessor for the assembled file path. The queue worker (which runs
     * as a different user) reads this file to push it to Bunny; it must not
     * re-assemble because it lacks write permission on the session directory.
     */
    public function getAssembledPath(MediaUploadSession $session): string
    {
        return $this->assembledPath($session);
    }

    private function parseChunkIndex(?string $value): int
    {
        if ($value === null || $value === '' || ! is_numeric($value)) {
            throw ValidationException::withMessages([
                'chunk_index' => ['A numeric X-Chunk-Index header is required.'],
            ]);
        }

        return (int) $value;
    }

    /**
     * @return array{start: int, end: int, total: int, length: int}|null
     */
    private function parseContentRange(string $header): ?array
    {
        if ($header === '') {
            return null;
        }
        // bytes 0-999/5000
        if (! preg_match('/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i', $header, $m)) {
            throw ValidationException::withMessages([
                'content_range' => ['Malformed Content-Range header.'],
            ]);
        }

        $start = (int) $m[1];
        $end = (int) $m[2];
        $total = $m[3] === '*' ? 0 : (int) $m[3];

        return [
            'start' => $start,
            'end' => $end,
            'total' => $total,
            'length' => ($end - $start + 1),
        ];
    }
}
