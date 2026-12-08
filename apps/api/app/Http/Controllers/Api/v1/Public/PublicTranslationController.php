<?php

namespace App\Http\Controllers\Api\v1\Public;

use App\Http\Controllers\Controller;
use App\Services\Translation\TranslationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PublicTranslationController extends Controller
{
    /**
     * Translate visitor-facing content on demand.
     *
     * The site is authored in Arabic; when a visitor switches to English the
     * browser sends the Arabic strings it found in the DOM and receives cached
     * machine translations. Results are persisted so each string is translated
     * once for the whole platform.
     */
    public function __invoke(Request $request, TranslationService $translator): JsonResponse
    {
        $data = $request->validate([
            'texts' => ['required', 'array', 'min:1', 'max:80'],
            'texts.*' => ['string', 'max:20000'],
            'source' => ['sometimes', 'string', Rule::in(['ar', 'en'])],
            'target' => ['sometimes', 'string', Rule::in(['ar', 'en'])],
        ]);

        $source = $data['source'] ?? 'ar';
        $target = $data['target'] ?? ($source === 'ar' ? 'en' : 'ar');

        if ($source === $target) {
            return response()->json(['translations' => []]);
        }

        $characters = array_sum(array_map(
            static fn (string $text): int => mb_strlen($text),
            $data['texts'],
        ));

        if ($characters > 60000) {
            return response()->json([
                'message' => 'Too much text in a single translation request.',
                'error' => 'TRANSLATION_PAYLOAD_TOO_LARGE',
            ], 422);
        }

        return response()->json([
            'translations' => $translator->translate($data['texts'], $source, $target),
        ]);
    }
}
