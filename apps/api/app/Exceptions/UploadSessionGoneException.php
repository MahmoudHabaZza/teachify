<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

/**
 * The resumable upload session the browser is referring to no longer exists or
 * can no longer be used (expired and reclaimed by the GC).
 *
 * It deliberately uses a stable machine-readable code + header so the upload
 * engine can distinguish "start a fresh session and re-upload" from ordinary
 * transient 4xx/5xx errors. Retrying the same dead session forever was what
 * made large uploads stall at ~50% and then fail permanently.
 */
class UploadSessionGoneException extends RuntimeException
{
    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage() ?: 'This upload session is no longer available. Please start a new upload.',
            'code' => 'UPLOAD_SESSION_GONE',
        ], Response::HTTP_GONE, [
            'X-Upload-Session-Error' => 'gone',
        ]);
    }
}
