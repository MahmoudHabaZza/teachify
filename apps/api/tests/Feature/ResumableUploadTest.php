<?php

namespace Tests\Feature;

use App\Models\MediaAsset;
use App\Models\MediaUploadChunk;
use App\Models\MediaUploadSession;
use App\Models\Tenant;
use App\Models\TenantIntegration;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\Media\ResumableUploadService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ResumableUploadTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // The media library writes non-video bytes to the configured media
        // disk (public in tests), while chunk staging uses the uploads disk.
        Storage::fake('public');
        Storage::fake('uploads');
    }

    private function createBunnyStorageIntegration(Tenant $tenant): void
    {
        TenantIntegration::create([
            'tenant_id' => $tenant->id,
            'provider' => 'bunny',
            'service' => 'storage',
            'status' => 'active',
            'external_id' => null,
            'config' => [
                'storage_zone_name' => 'zone-'.$tenant->id,
                'cdn_base_url' => 'https://cdn.example.test',
                'client_upload_key' => 'upload-key',
                'password' => 'secret',
                'status' => 'active',
            ],
        ]);
    }

    private function createBunnyStreamIntegration(Tenant $tenant): void
    {
        TenantIntegration::create([
            'tenant_id' => $tenant->id,
            'provider' => 'bunny',
            'service' => 'stream',
            'status' => 'active',
            'external_id' => null,
            'config' => [
                'library_id' => 'library-'.$tenant->id,
                'api_region' => 'video',
                'client_upload_key' => 'upload-key',
                'webhook_secret' => 'test-secret',
            ],
        ]);
    }

    private function memberWithRole(Tenant $tenant, string $roleSlug): TenantUser
    {
        $this->seedTenantPermissions($tenant);

        $membership = TenantUser::factory()->create([
            'tenant_id' => $tenant->id,
            'user_id' => User::factory()->create()->id,
            'status' => 'active',
        ]);

        $role = \App\Models\Role::query()
            ->where('tenant_id', $tenant->id)
            ->where('slug', $roleSlug)
            ->firstOrFail();

        $membership->roles()->attach($role->id, ['tenant_id' => $tenant->id]);

        return $membership->load('user');
    }

    private function seedTenantPermissions(Tenant $tenant): void
    {
        if (\App\Models\Role::query()->where('tenant_id', $tenant->id)->exists()) {
            return;
        }

        $this->seed(\Database\Seeders\IdentityAccessSeeder::class);
    }

    private function tenantHeader(Tenant $tenant): array
    {
        return ['X-Tenant-ID' => (string) $tenant->id];
    }

    private function createTenant(): Tenant
    {
        $tenant = Tenant::factory()->create(['status' => 'active']);
        $tenant->forceFill(['plan' => ['name' => 'Test Plan', 'limits' => []]])->save();

        \App\Models\Usage\TenantUsage::create([
            'tenant_id' => $tenant->id,
            'storage_bytes' => 0,
            'bandwidth_bytes' => 0,
            'stream_bandwidth_bytes' => 0,
            'cdn_bandwidth_bytes' => 0,
            'requests' => 0,
            'views' => 0,
            'uploaded_files' => 0,
            'uploaded_videos' => 0,
            'collections' => 0,
            'folders' => 0,
        ]);

        return $tenant;
    }

    /**
     * Compute the combined file digest the same way the client engine does:
     * SHA-256 over the concatenation of the per-chunk SHA-256 hex strings.
     *
     * @param array<int, string> $chunkHashes
     */
    private function combinedHash(array $chunkHashes): string
    {
        ksort($chunkHashes);

        return hash('sha256', implode('', $chunkHashes));
    }

    private function putChunk(Tenant $tenant, MediaUploadSession $session, int $index, string $bytes, string $hash, int $byteOffset = 0): \Illuminate\Testing\TestResponse
    {
        $length = strlen($bytes);
        $end = $byteOffset + $length - 1;
        $fileSize = $session->size;

        $headers = array_merge($this->tenantHeader($tenant), [
            'X-Chunk-Index' => (string) $index,
            'X-Chunk-Hash' => $hash,
            'Content-Type' => 'application/octet-stream',
            'Content-Range' => "bytes {$byteOffset}-{$end}/{$fileSize}",
        ]);

        return $this->call(
            'PUT',
            "/api/v1/media-library/upload/resumable/{$session->id}/chunk",
            [],
            [],
            [],
            $this->transformHeadersToServerVars($headers),
            $bytes,
        );
    }

    public function test_finalize_rejects_non_video_bytes_renamed_as_a_video(): void
    {
        $tenant = $this->createTenant();
        $this->createBunnyStreamIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        // Real PNG bytes deliberately declared as a video so Bunny is never
        // handed an image even when the client spoofs name + MIME + type.
        $content = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
            true,
        );
        $hash = hash('sha256', $content);
        $fileHash = $this->combinedHash([0 => $hash]);

        $intent = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'library' => 'videos',
            'type' => 'video',
            'original_filename' => 'poster.mp4',
            'mime_type' => 'video/mp4',
            'size_bytes' => strlen($content),
            'total_chunks' => 1,
        ], $this->tenantHeader($tenant))->assertCreated();

        $session = MediaUploadSession::findOrFail($intent->json('data.session_id'));
        $this->putChunk($tenant, $session, 0, $content, $hash)->assertOk();

        $this->postJson(
            "/api/v1/media-library/upload/resumable/{$session->id}/finalize",
            ['file_hash' => $fileHash],
            $this->tenantHeader($tenant),
        )->assertStatus(422);

        $asset = MediaAsset::findOrFail($intent->json('data.asset.id'));
        $this->assertSame('bunny', $asset->provider);
        $this->assertSame('stream', $asset->provider_service);
        $this->assertNotSame('ready', $asset->status);
    }

    public function test_resumable_pipeline_assembles_verifies_and_cleans_up(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $content = random_bytes(2500);
        $chunk0 = substr($content, 0, 1500);
        $chunk1 = substr($content, 1500, 1000);
        $hash0 = hash('sha256', $chunk0);
        $hash1 = hash('sha256', $chunk1);
        $fileHash = $this->combinedHash([0 => $hash0, 1 => $hash1]);

        $intent = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'sample.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant));

        $intent->assertCreated();
        $sessionId = $intent->json('data.session_id');
        $session = MediaUploadSession::findOrFail($sessionId);

        // Upload the two chunks.
        $this->putChunk($tenant, $session, 0, $chunk0, $hash0)->assertOk();
        $this->putChunk($tenant, $session, 1, $chunk1, $hash1, 1500)->assertOk();

        // Resume reflects a fully uploaded session.
        $resume = $this->getJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/resume",
            $this->tenantHeader($tenant),
        );
        $resume->assertOk();
        $resume->assertJsonPath('data.completed_chunks', [0, 1]);
        $resume->assertJsonPath('data.remaining_chunks', []);
        $resume->assertJsonPath('data.next_chunk', null);

        // Finalize writes the assembled bytes to the tenant's own disk; no
        // Bunny storage/stream client is involved for a non-video upload.
        $finalize = $this->postJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/finalize",
            ['file_hash' => $fileHash],
            $this->tenantHeader($tenant),
        );
        $finalize->assertOk();
        $finalize->assertJsonPath('data.asset.status', 'ready');

        $asset = MediaAsset::findOrFail($finalize->json('data.asset.id'));
        $this->assertSame('local', $asset->provider);
        Storage::disk('public')->assertExists($asset->storage_key);
        $this->assertSame($content, Storage::disk('public')->get($asset->storage_key));

        // Chunks and their temporary files are gone; the session is complete.
        $this->assertDatabaseHas('media_upload_sessions', [
            'id' => $sessionId,
            'completed' => true,
            'status' => 'completed',
        ]);
        $this->assertSame(0, MediaUploadChunk::where('media_upload_session_id', $sessionId)->count());
        Storage::disk('uploads')->assertMissing("{$tenant->id}/{$sessionId}/chunks/0.part");
        Storage::disk('uploads')->assertMissing("{$tenant->id}/{$sessionId}/chunks/1.part");
    }

    public function test_resume_returns_only_missing_chunks_on_recovery(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $chunk0 = random_bytes(1500);
        $hash0 = hash('sha256', $chunk0);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'recovered.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $this->putChunk($tenant, $session, 0, $chunk0, $hash0)->assertOk();

        $resume = $this->getJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/resume",
            $this->tenantHeader($tenant),
        );

        $resume->assertJsonPath('data.completed_chunks', [0]);
        $resume->assertJsonPath('data.remaining_chunks', [1]);
        $resume->assertJsonPath('data.next_chunk', 1);
    }

    public function test_finalize_rejects_checksum_mismatch(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $chunk0 = random_bytes(1500);
        $chunk1 = random_bytes(1000);
        $hash0 = hash('sha256', $chunk0);
        $hash1 = hash('sha256', $chunk1);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'bad.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $this->putChunk($tenant, $session, 0, $chunk0, $hash0)->assertOk();
        $this->putChunk($tenant, $session, 1, $chunk1, $hash1, 1500)->assertOk();

        $this->postJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/finalize",
            ['file_hash' => str_repeat('a', 64)],
            $this->tenantHeader($tenant),
        )->assertStatus(422);

        // Session stays incomplete and the chunks remain for a retry.
        $this->assertDatabaseHas('media_upload_sessions', ['id' => $sessionId, 'completed' => false]);
        $this->assertSame(2, MediaUploadChunk::where('media_upload_session_id', $sessionId)->count());
    }

    public function test_chunk_checksum_mismatch_is_rejected(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $chunk0 = random_bytes(1500);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'corrupt.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $this->putChunk($tenant, $session, 0, $chunk0, str_repeat('f', 64))->assertStatus(422);

        $this->assertSame(0, MediaUploadChunk::where('media_upload_session_id', $sessionId)->count());
    }

    public function test_garbage_collect_purges_abandoned_session_and_draft_asset(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'abandoned.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $assetId = $session->asset_id;

        // Simulate an abandoned, long-expired session.
        MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('id', $sessionId)
            ->update(['expires_at' => now()->subDay(), 'updated_at' => now()->subDay()]);

        $purged = app(ResumableUploadService::class)->garbageCollect();
        $this->assertGreaterThanOrEqual(1, $purged);

        $this->assertDatabaseMissing('media_upload_sessions', ['id' => $sessionId]);
        $this->assertDatabaseMissing('media_assets', ['id' => $assetId]);
        Storage::disk('uploads')->assertMissing("{$tenant->id}/{$sessionId}/chunks");
    }

    public function test_large_upload_session_gets_a_full_day_and_renews_on_activity(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $bytes = random_bytes(64);
        $hash = hash('sha256', $bytes);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'long-upload.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 64,
            'total_chunks' => 1,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $this->assertGreaterThan(now()->addHours(23), $session->expires_at);
        $this->assertLessThanOrEqual(now()->addHours(24)->addMinute(), $session->expires_at);

        // Simulate the old 120-minute deadline expiring mid-upload.
        MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('id', $sessionId)
            ->update(['expires_at' => now()->subMinute()]);

        // Resuming is explicit activity: a still-present session is renewed
        // instead of being rejected, so the client keeps its uploaded chunks.
        $resume = $this->getJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/resume",
            $this->tenantHeader($tenant),
        );
        $resume->assertOk();
        $this->assertGreaterThan(
            now(),
            \Illuminate\Support\Carbon::parse($resume->json('data.expires_at')),
        );

        $this->putChunk($tenant, $session->fresh(), 0, $bytes, $hash)->assertOk();
        $this->assertGreaterThan(now(), $session->fresh()->expires_at);
    }

    public function test_expired_chunk_upload_returns_machine_readable_gone_error(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'expired.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 64,
            'total_chunks' => 1,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        MediaUploadSession::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('id', $sessionId)
            ->update(['expires_at' => now()->subMinute()]);

        $this->putChunk($tenant, $session->fresh(), 0, random_bytes(64), hash('sha256', 'x'))
            ->assertStatus(410)
            ->assertJsonPath('code', 'UPLOAD_SESSION_GONE');
    }

    public function test_gc_does_not_purge_a_session_that_is_still_receiving_chunks(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $bytes = random_bytes(64);
        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'still-uploading.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 128,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);
        $this->putChunk($tenant, $session, 0, $bytes, hash('sha256', $bytes))->assertOk();

        // The FIRST chunk is old (a long upload), but the session itself was
        // just touched by a newer chunk. The old per-chunk GC rule deleted
        // exactly these healthy sessions.
        MediaUploadChunk::query()
            ->where('media_upload_session_id', $sessionId)
            ->update(['updated_at' => now()->subHours(5)]);

        app(ResumableUploadService::class)->garbageCollect(1440, 1440);

        $this->assertDatabaseHas('media_upload_sessions', ['id' => $sessionId, 'completed' => false]);
        $this->assertSame(1, MediaUploadChunk::where('media_upload_session_id', $sessionId)->count());
    }

    /* ------------------------------------------------------------------ *
     * Regression coverage: resumable reliability + idempotency
     * ------------------------------------------------------------------ */

    private function createTwoChunkSession(array $overrides = []): array
    {
        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $content = random_bytes(2500);
        $chunk0 = substr($content, 0, 1500);
        $chunk1 = substr($content, 1500, 1000);
        $hash0 = hash('sha256', $chunk0);
        $hash1 = hash('sha256', $chunk1);
        $fileHash = $this->combinedHash([0 => $hash0, 1 => $hash1]);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', array_merge([
            'type' => 'file',
            'original_filename' => 'sample.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $overrides), $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);

        return compact('tenant', 'member', 'content', 'chunk0', 'chunk1', 'hash0', 'hash1', 'fileHash', 'sessionId', 'session');
    }

    /** Retrying a chunk that was already uploaded is safe and idempotent. */
    public function test_duplicate_chunk_is_idempotent_and_finalize_succeeds(): void
    {
        Storage::fake('uploads');

        $f = $this->createTwoChunkSession();

        // Upload both chunks, then re-send chunk 0 (simulating a client retry).
        $this->putChunk($f['tenant'], $f['session'], 0, $f['chunk0'], $f['hash0'])->assertOk();
        $this->putChunk($f['tenant'], $f['session'], 1, $f['chunk1'], $f['hash1'], 1500)->assertOk();
        $this->putChunk($f['tenant'], $f['session'], 0, $f['chunk0'], $f['hash0'])->assertOk();

        // Exactly one DB row per chunk index (no duplication/corruption).
        $this->assertSame(
            1,
            MediaUploadChunk::where('media_upload_session_id', $f['sessionId'])
                ->where('chunk_index', 0)
                ->count(),
        );

        $finalize = $this->postJson(
            "/api/v1/media-library/upload/resumable/{$f['sessionId']}/finalize",
            ['file_hash' => $f['fileHash']],
            $this->tenantHeader($f['tenant']),
        );
        $finalize->assertOk();

        $asset = MediaAsset::findOrFail($finalize->json('data.asset.id'));
        $this->assertSame('local', $asset->provider);
        Storage::disk('public')->assertExists($asset->storage_key);
        $this->assertSame($f['content'], Storage::disk('public')->get($asset->storage_key));
    }

    /** An incomplete upload (missing chunk) can never become ready. */
    public function test_incomplete_upload_cannot_be_finalized(): void
    {
        Storage::fake('uploads');

        $f = $this->createTwoChunkSession();
        $this->putChunk($f['tenant'], $f['session'], 0, $f['chunk0'], $f['hash0'])->assertOk();

        $resp = $this->postJson(
            "/api/v1/media-library/upload/resumable/{$f['sessionId']}/finalize",
            ['file_hash' => $f['fileHash']],
            $this->tenantHeader($f['tenant']),
        );
        $resp->assertStatus(422);

        $this->assertDatabaseHas('media_upload_sessions', ['id' => $f['sessionId'], 'completed' => false]);
        $asset = MediaAsset::findOrFail($f['session']->media_asset_id);
        $this->assertNotSame('ready', $asset->status);
    }

    /** A final byte-count mismatch on assembly is rejected (size not checked). */
    public function test_finalize_rejects_when_declared_size_does_not_match_assembly(): void
    {
        Storage::fake('uploads');

        // Declare a size larger than the actual chunked body we upload.
        $f = $this->createTwoChunkSession(['size_bytes' => 9999]);

        // Content-Range total must match the session size, so send a full-range header.
        $this->putChunk($f['tenant'], $f['session'], 0, $f['chunk0'], $f['hash0'])->assertOk();
        $this->putChunk($f['tenant'], $f['session'], 1, $f['chunk1'], $f['hash1'], 1500)->assertOk();

        $resp = $this->postJson(
            "/api/v1/media-library/upload/resumable/{$f['sessionId']}/finalize",
            [],
            $this->tenantHeader($f['tenant']),
        );
        // 2500 assembled != 9999 declared -> rejected; never becomes ready.
        $resp->assertStatus(422);
        $asset = MediaAsset::findOrFail($f['session']->media_asset_id);
        $this->assertNotSame('ready', $asset->status);
    }

    /** Finalize is idempotent and creates exactly one MediaAsset. */
    public function test_finalize_runs_once_and_creates_exactly_one_asset(): void
    {
        Storage::fake('uploads');

        $f = $this->createTwoChunkSession();
        $this->putChunk($f['tenant'], $f['session'], 0, $f['chunk0'], $f['hash0'])->assertOk();
        $this->putChunk($f['tenant'], $f['session'], 1, $f['chunk1'], $f['hash1'], 1500)->assertOk();

        $url = "/api/v1/media-library/upload/resumable/{$f['sessionId']}/finalize";
        $first = $this->postJson($url, ['file_hash' => $f['fileHash']], $this->tenantHeader($f['tenant']));
        $first->assertOk();

        // A second finalize returns 200 and does not create a second asset.
        $second = $this->postJson($url, ['file_hash' => $f['fileHash']], $this->tenantHeader($f['tenant']));
        $second->assertOk();
        $this->assertSame(
            $first->json('data.asset.id'),
            $second->json('data.asset.id'),
        );

        $asset = MediaAsset::findOrFail($first->json('data.asset.id'));
        Storage::disk('public')->assertExists($asset->storage_key);
        $this->assertSame($f['content'], Storage::disk('public')->get($asset->storage_key));

        $this->assertSame(
            1,
            MediaAsset::where('tenant_id', $f['tenant']->id)
                ->where('original_filename', 'sample.bin')
                ->count(),
        );
    }

    /** A large multi-chunk upload (small-video surrogate) finalizes cleanly. */
    public function test_many_chunk_upload_succeeds_small_video_surrogate(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $chunkCount = 60;
        $chunkSize = 512;
        $content = random_bytes($chunkCount * $chunkSize);
        $hashes = [];
        $sizeBytes = strlen($content);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'large.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => $sizeBytes,
            'total_chunks' => $chunkCount,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);

        for ($i = 0; $i < $chunkCount; $i++) {
            $bytes = substr($content, $i * $chunkSize, $chunkSize);
            $hash = hash('sha256', $bytes);
            $hashes[$i] = $hash;
            $this->putChunk($tenant, $session, $i, $bytes, $hash, $i * $chunkSize)->assertOk();
        }

        // Resume reports every chunk uploaded.
        $resume = $this->getJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/resume",
            $this->tenantHeader($tenant),
        );
        $resume->assertOk();
        $resume->assertJsonCount($chunkCount, 'data.completed_chunks');
        $resume->assertJsonPath('data.remaining_chunks', []);

        $fileHash = $this->combinedHash($hashes);

        $finalize = $this->postJson(
            "/api/v1/media-library/upload/resumable/{$sessionId}/finalize",
            ['file_hash' => $fileHash],
            $this->tenantHeader($tenant),
        );
        $finalize->assertOk();

        $asset = MediaAsset::findOrFail($finalize->json('data.asset.id'));
        $this->assertSame('local', $asset->provider);
        Storage::disk('public')->assertExists($asset->storage_key);
        $this->assertSame($content, Storage::disk('public')->get($asset->storage_key));
    }

    /** A session created by one tenant cannot be written to by another. */
    public function test_tenant_isolation_for_chunk_upload(): void
    {
        Storage::fake('uploads');

        $tenant = $this->createTenant();
        $this->createBunnyStorageIntegration($tenant);
        $member = $this->memberWithRole($tenant, 'tenant_owner');
        Sanctum::actingAs($member->user);

        $chunk = random_bytes(1500);
        $hash = hash('sha256', $chunk);

        $sessionId = $this->postJson('/api/v1/media-library/upload/resumable/intent', [
            'type' => 'file',
            'original_filename' => 'iso.bin',
            'mime_type' => 'application/octet-stream',
            'size_bytes' => 2500,
            'total_chunks' => 2,
        ], $this->tenantHeader($tenant))->json('data.session_id');

        $session = MediaUploadSession::findOrFail($sessionId);

        // Another tenant attempting to write to this session is rejected.
        $otherTenant = $this->createTenant();
        $this->putChunk($otherTenant, $session, 0, $chunk, $hash)->assertStatus(404);

        // No chunk row was created for the foreign write.
        $this->assertSame(
            0,
            MediaUploadChunk::where('media_upload_session_id', $sessionId)->count(),
        );
    }
}
