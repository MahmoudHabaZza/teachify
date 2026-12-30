<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Containment boundary for unexpected upload failures: the browser sees a
 * safe, retryable error without stack traces, while the failing session is
 * isolated from every other tenant and request.
 */
class UploadProcessingException extends RuntimeException
{
    public function __construct(
        public readonly string $operation,
        public readonly int $sessionId,
    ) {
        parent::__construct("Upload {$operation} could not be completed for session {$sessionId}.");
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => 'حدث عطل مؤقت أثناء معالجة ملف الرفع، لم يتأثر أي ملف آخر. سيتم إعادة المحاولة تلقائياً.',
            'code' => 'UPLOAD_PROCESSING_FAILED',
        ], 503)->header('Retry-After', '5');
    }
}
