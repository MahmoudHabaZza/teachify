<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Services\Translation\LibreTranslateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class TranslationController extends Controller
{
    public function batch(Request $request, LibreTranslateService $translator): JsonResponse
    {
        $validated = $request->validate([
            'target_locale' => ['sometimes', 'string', 'in:en'],
            'texts' => ['required', 'array', 'min:1', 'max:64'],
            'texts.*' => ['required', 'string', 'max:12000'],
        ]);

        $texts = array_values($validated['texts']);
        $totalCharacters = array_sum(array_map('mb_strlen', $texts));
        if ($totalCharacters > 24000) {
            return response()->json(['message' => 'Translation batch is too large.'], 413);
        }

        $tenantScope = app()->bound('currentTenant')
            ? (int) app('currentTenant')->getKey()
            : 0;

        try {
            return response()->json([
                'data' => [
                    'translations' => $translator->translateArabicToEnglish($texts, $tenantScope),
                ],
            ]);
        } catch (RuntimeException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'code' => 'TRANSLATION_UNAVAILABLE',
            ], 503);
        }
    }
}
