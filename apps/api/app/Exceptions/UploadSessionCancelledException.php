<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

/**
 * The upload was explicitly cancelled (or its asset was deleted) by the user.
 *
 * Unlike UploadSessionGoneException, the browser must NOT create a fresh
 * session and resume: the upload and its Bunny video were intentionally
 * removed. A distinct code + header lets the upload engine stop immediately
 * and clear the local persisted session.
 */
class UploadSessionCancelledException extends RuntimeException
{
    public function render(): JsonResponse
    {
        return response()->json([
            'message' => 'تم إلغاء رفع هذا الملف وحذفه من الخادم.',
            'code' => 'UPLOAD_SESSION_CANCELLED',
        ], Response::HTTP_GONE, [
            'X-Upload-Session-Error' => 'cancelled',
        ]);
    }
}
