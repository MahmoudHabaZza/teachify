<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * A single upload (or a single tenant) exceeded its bounded concurrency budget.
 * HTTP 429 is retryable by the browser chunk engine (mapped to a "server"
 * error) without affecting any other tenant or the API as a whole.
 */
class UploadConcurrencyException extends RuntimeException
{
    public function __construct(
        public readonly string $errorCode = 'UPLOAD_BUSY',
    ) {
        parent::__construct('Upload concurrency budget exhausted: '.$errorCode);
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => 'الخادم يستقبل طلبات رفع أخرى حالياً، سيتم إعادة المحاولة تلقائياً خلال لحظات.',
            'code' => $this->errorCode,
        ], 429)->header('Retry-After', '5');
    }
}
