<?php

namespace Tests\Feature;

use App\Exceptions\UploadConcurrencyException;
use App\Exceptions\UploadProcessingException;
use App\Exceptions\UploadSessionCancelledException;
use App\Models\MediaUploadSession;
use App\Services\Media\UploadFaultGuard;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/**
 * Upload faults must stay contained to the failing session/tenant and never
 * surface raw internals or take down tenant API traffic.
 */
class UploadFaultIsolationTest extends TestCase
{
    public function makeSession(int $id = 9101, int $tenantId = 77): MediaUploadSession
    {
        $session = new MediaUploadSession();
        $session->forceFill(['id' => $id, 'tenant_id' => $tenantId]);

        return $session;
    }

    public function test_parallel_chunk_slots_are_bounded_per_makeSession(): void
    {
        config()->set('media.upload_max_parallel_chunks_per_session', 2);
        config()->set('media.upload_max_parallel_chunks_per_tenant', 12);

        $session = $this->makeSession();

        $first = new UploadFaultGuard();
        $first->acquireChunkSlots($session);
        $second = new UploadFaultGuard();
        $second->acquireChunkSlots($session);

        $this->expectException(UploadConcurrencyException::class);
        $this->expectExceptionMessage('UPLOAD_BUSY');

        try {
            $third = new UploadFaultGuard();
            $third->acquireChunkSlots($session);
        } finally {
            unset($first, $second);
        }
    }

    public function test_unexpected_fault_is_contained_into_retryable_response(): void
    {
        $guard = new UploadFaultGuard();

        try {
            $guard->runProtected('chunk', $this->makeSession(), function (): never {
                throw new \RuntimeException('secret database stack trace');
            });
            $this->fail('Expected UploadProcessingException.');
        } catch (UploadProcessingException $e) {
            $response = $e->render();
            $this->assertSame(503, $response->getStatusCode());
            $this->assertSame('UPLOAD_PROCESSING_FAILED', $response->getData(true)['code']);
            $this->assertStringNotContainsString('secret database stack trace', (string) $response->getContent());
        }
    }

    public function test_domain_exceptions_pass_through_unchanged(): void
    {
        $guard = new UploadFaultGuard();

        foreach ([new UploadSessionCancelledException(), ValidationException::withMessages(['chunk' => ['bad']])] as $expected) {
            try {
                $guard->runProtected('chunk', $this->makeSession(), function () use ($expected): never {
                    throw $expected;
                });
                $this->fail('Expected domain exception to pass through.');
            } catch (UploadProcessingException) {
                $this->fail('Domain exception was swallowed by the containment boundary.');
            } catch (\Throwable $actual) {
                $this->assertSame(get_class($expected), get_class($actual), $actual->getMessage());
                $this->assertSame($expected->getMessage(), $actual->getMessage());
            }
        }
    }
}
