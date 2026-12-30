<?php

namespace App\Services\Media;

use App\Exceptions\UploadConcurrencyException;
use App\Exceptions\UploadProcessingException;
use App\Models\MediaUploadSession;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Cache\Lock;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Fault-isolation boundary for the resumable upload transport.
 *
 * Uploads run on a dedicated PHP-FPM pool so even a saturated upload can never
 * starve tenant API traffic, but a single tenant could still open enough
 * parallel chunks to exhaust that pool. These file-backed slot locks bound
 * concurrency per session and per tenant, serialize finalize (avoiding double
 * assembly / double Bunny pushes), and convert unexpected low-level failures
 * into structured retryable responses scoped to the single upload session.
 */
class UploadFaultGuard
{
    /** Keep lock handles alive for the full lifetime of the request. */
    /** @var array<int, Lock> */
    private array $heldLocks = [];

    /**
     * Acquire bounded parallel chunk slots for one session + tenant.
     *
     * @throws UploadConcurrencyException
     */
    public function acquireChunkSlots(MediaUploadSession $session): void
    {
        $store = Cache::store('file');
        $ttl = (int) config('media.upload_slot_ttl_seconds', 90);
        $sessionSlots = max(1, (int) config('media.upload_max_parallel_chunks_per_session', 6));
        $tenantSlots = max($sessionSlots, (int) config('media.upload_max_parallel_chunks_per_tenant', 12));

        $sessionLock = null;
        for ($slot = 1; $slot <= $sessionSlots; $slot += 1) {
            $candidate = $store->lock("upload:chunk:s{$session->id}:{$slot}", $ttl);
            if ($candidate->get()) {
                $sessionLock = $candidate;
                break;
            }
        }

        if ($sessionLock === null) {
            throw new UploadConcurrencyException('UPLOAD_BUSY');
        }

        $this->heldLocks[] = $sessionLock;

        for ($slot = 1; $slot <= $tenantSlots; $slot += 1) {
            $candidate = $store->lock("upload:tenant:t{$session->tenant_id}:{$slot}", $ttl);
            if ($candidate->get()) {
                $this->heldLocks[] = $candidate;
                return;
            }
        }

        throw new UploadConcurrencyException('UPLOAD_TENANT_BUSY');
    }

    /**
     * Only one finalize may assemble / dispatch a given session at a time.
     *
     * @throws UploadConcurrencyException
     */
    public function acquireFinalizeLock(MediaUploadSession $session): void
    {
        $lock = Cache::store('file')->lock("upload:finalize:s{$session->id}", 180);

        if (! $lock->block(10)) {
            throw new UploadConcurrencyException('UPLOAD_FINALIZE_BUSY');
        }

        $this->heldLocks[] = $lock;
    }

    /**
     * Run an upload operation behind a containment boundary: expected domain
     * exceptions pass through untouched, while unexpected throwables are logged
     * with context and converted into a safe, retryable error. A failure here
     * affects only the caller's upload session, never the tenant or platform.
     *
     * @template T
     * @param callable(): T $operation
     * @return T
     */
    public function runProtected(string $operation, MediaUploadSession $session, callable $callback): mixed
    {
        try {
            return $callback();
        } catch (
            ValidationException
            | UploadConcurrencyException
            | UploadProcessingException
            | \App\Exceptions\UploadSessionCancelledException
            | \App\Exceptions\UploadSessionGoneException
            | AuthorizationException
            | HttpResponseException
            | HttpException $e
        ) {
            throw $e;
        } catch (Throwable $e) {
            Log::error('media: isolated upload fault', [
                'operation' => $operation,
                'session_id' => $session->id,
                'tenant_id' => $session->tenant_id,
                'exception' => get_class($e),
                'error' => $e->getMessage(),
            ]);

            throw new UploadProcessingException($operation, $session->id);
        }
    }

    /** Release any locks still held (defensive; PHP also releases on request end). */
    public function __destruct()
    {
        foreach ($this->heldLocks as $lock) {
            try {
                $lock->release();
            } catch (Throwable) {
                // Locks expire on their own TTL.
            }
        }
    }
}
