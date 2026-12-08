<?php

namespace App\Services\Translation;

use App\Models\ContentTranslation;
use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Fast, cached Arabic/English content translation.
 *
 * Google Translate's public web endpoint gives substantially more natural
 * Arabic/English copy than the tiny self-hosted Argos model, and lets us batch
 * requests without a paid API key. Cached results make repeat visits local.
 */
class TranslationService
{
    private const MAX_BATCH_ITEMS = 30;
    private const MAX_BATCH_URL_CHARS = 5_500;

    /** @param list<string> $texts @return array<string, string> */
    public function translate(array $texts, string $source, string $target): array
    {
        $unique = [];
        foreach ($texts as $text) {
            $text = trim($text);
            if ($text === '' || mb_strlen($text) < (int) config('translation.min_length', 2)) {
                continue;
            }
            if ($source === 'ar' && ! $this->containsArabic($text)) {
                continue;
            }
            $unique[$text] = $text;
        }

        if ($unique === []) {
            return [];
        }

        $hashes = [];
        foreach ($unique as $text) {
            $hashes[$text] = ContentTranslation::fingerprint($text, $source, $target);
        }

        $cachedRows = DB::table('content_translations')
            ->where('target_locale', $target)
            ->whereIn('provider', ['google-web-v2', 'libre-fallback-v1'])
            ->whereNotNull('translated_text')
            ->where('translated_text', '<>', '')
            ->whereColumn('translated_text', '<>', 'source_text')
            ->whereIn('source_hash', array_values($hashes))
            ->get(['source_hash', 'source_text', 'translated_text']);

        $translations = [];
        foreach ($cachedRows as $row) {
            $translations[$row->source_text] = $row->translated_text;
        }

        $missing = array_diff_key($unique, $translations);
        if ($missing !== []) {
            $translated = $this->translateWithGoogle(array_values($missing), $source, $target);
            $provider = 'google-web-v2';

            // If Google's public endpoint is temporarily unavailable, keep the
            // language switch usable with the self-hosted offline model.
            if ($translated === null) {
                $translated = $this->translateWithLibreTranslate(array_values($missing), $source, $target);
                $provider = 'libre-fallback-v1';
            }

            $now = now();
            $rows = [];
            foreach (array_values($missing) as $index => $text) {
                $value = trim($translated[$index] ?? '');
                if ($value === '') {
                    continue;
                }
                $translations[$text] = $value;
                $rows[] = [
                    'source_hash' => $hashes[$text],
                    'source_locale' => $source,
                    'target_locale' => $target,
                    'source_text' => $text,
                    'translated_text' => $value,
                    'provider' => $provider,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            if ($rows !== []) {
                DB::table('content_translations')->upsert(
                    $rows,
                    ['source_hash', 'target_locale'],
                    ['source_locale', 'source_text', 'translated_text', 'provider', 'updated_at'],
                );
            }
        }

        $result = [];
        foreach ($unique as $text) {
            if (isset($translations[$text])) {
                $result[$text] = $translations[$text];
            }
        }

        return $result;
    }

    /** @param list<string> $texts @return list<string>|null */
    private function translateWithGoogle(array $texts, string $source, string $target): ?array
    {
        $segmentsByText = [];
        $segments = [];
        foreach ($texts as $text) {
            $parts = $this->splitLongText($text);
            $segmentsByText[] = count($segments);
            array_push($segments, ...$parts);
        }

        $endpoint = (string) config('translation.google.batch_endpoint');
        $batches = $this->makeBatches($segments, $endpoint, $source, $target);
        try {
            $responses = Http::pool(function (Pool $pool) use ($batches, $endpoint, $source, $target) {
                $requests = [];
                foreach ($batches as $index => $batch) {
                    $query = http_build_query([
                        'client' => 'dict-chrome-ex',
                        'sl' => $source,
                        'tl' => $target,
                    ]);
                    $query .= '&'.implode('&', array_map(
                        static fn (string $text): string => 'q='.rawurlencode($text),
                        $batch,
                    ));

                    $requests[] = $pool->as((string) $index)
                        ->withHeaders([
                            'User-Agent' => (string) config('translation.google.user_agent'),
                            'Accept' => 'application/json, text/plain, */*',
                        ])
                        ->timeout((int) config('translation.google.timeout', 10))
                        ->get($endpoint.'?'.$query);
                }

                return $requests;
            });
        } catch (\Throwable) {
            return null;
        }

        $result = [];
        foreach ($batches as $index => $batch) {
            $response = $responses[(string) $index] ?? null;
            if (! $response || ! $response->successful()) {
                return null;
            }

            $items = $this->readGoogleBatch($response->json(), count($batch));
            if ($items === null) {
                return null;
            }
            array_push($result, ...$items);
        }

        if (count($result) !== count($segments)) {
            return null;
        }

        $collapsed = [];
        foreach ($segmentsByText as $index => $start) {
            $end = $segmentsByText[$index + 1] ?? count($result);
            $collapsed[] = implode(' ', array_slice($result, $start, $end - $start));
        }

        return $collapsed;
    }

    /** @return list<string> */
    private function splitLongText(string $text): array
    {
        if (strlen(rawurlencode($text)) <= 3_500) {
            return [$text];
        }

        $sentences = preg_split('/(?<=[.!?؟])\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [$text];
        $parts = [];
        $current = '';

        foreach ($sentences as $sentence) {
            $words = preg_split('/\s+/u', $sentence, -1, PREG_SPLIT_NO_EMPTY) ?: [$sentence];
            foreach ($words as $word) {
                if (strlen(rawurlencode($word)) > 3_500) {
                    // Keep every character in an unusually long unbroken
                    // value (for example a pasted URL or encoded identifier).
                    foreach (mb_str_split($word, 350) as $wordPart) {
                        $candidate = $current === '' ? $wordPart : $current.' '.$wordPart;
                        if ($current !== '' && strlen(rawurlencode($candidate)) > 3_500) {
                            $parts[] = $current;
                            $current = $wordPart;
                        } else {
                            $current = $candidate;
                        }
                    }
                    continue;
                }
                $candidate = $current === '' ? $word : $current.' '.$word;
                if ($current !== '' && strlen(rawurlencode($candidate)) > 3_500) {
                    $parts[] = $current;
                    $current = $word;
                } else {
                    $current = $candidate;
                }
            }
            if (strlen(rawurlencode($current)) > 2_800) {
                $parts[] = $current;
                $current = '';
            }
        }

        if (trim($current) !== '') {
            $parts[] = trim($current);
        }

        return $parts === [] ? [$text] : $parts;
    }

    /** @param list<string> $texts @return list<list<string>> */
    private function makeBatches(array $texts, string $endpoint, string $source, string $target): array
    {
        $prefixLength = strlen($endpoint.'?'.http_build_query([
            'client' => 'dict-chrome-ex', 'sl' => $source, 'tl' => $target,
        ]).'&');
        $batches = [];
        $batch = [];
        $urlLength = $prefixLength;

        foreach ($texts as $text) {
            $encodedLength = 2 + strlen(rawurlencode($text));
            if ($batch !== [] && (count($batch) >= self::MAX_BATCH_ITEMS || $urlLength + $encodedLength > self::MAX_BATCH_URL_CHARS)) {
                $batches[] = $batch;
                $batch = [];
                $urlLength = $prefixLength;
            }
            $batch[] = $text;
            $urlLength += $encodedLength;
        }

        if ($batch !== []) {
            $batches[] = $batch;
        }

        return $batches;
    }

    /** @return list<string>|null */
    private function readGoogleBatch(mixed $payload, int $expected): ?array
    {
        if (! is_array($payload)) {
            return null;
        }

        $result = [];
        foreach ($payload as $item) {
            if (is_string($item)) {
                $result[] = html_entity_decode($item, ENT_QUOTES | ENT_HTML5, 'UTF-8');
                continue;
            }
            if (is_array($item)) {
                $candidate = $item['value'] ?? $item[0] ?? null;
                if (is_string($candidate)) {
                    $result[] = html_entity_decode($candidate, ENT_QUOTES | ENT_HTML5, 'UTF-8');
                }
            }
        }

        return count($result) === $expected ? $result : null;
    }

    /** @param list<string> $texts @return list<string> */
    private function translateWithLibreTranslate(array $texts, string $source, string $target): array
    {
        $baseUrl = rtrim((string) config('services.libretranslate.url', 'http://127.0.0.1:5000'), '/');
        try {
            $responses = Http::pool(function (Pool $pool) use ($texts, $source, $target, $baseUrl) {
                $requests = [];
                foreach ($texts as $index => $text) {
                    $requests[] = $pool->as((string) $index)
                        ->timeout((int) config('services.libretranslate.timeout', 10))
                        ->post($baseUrl.'/translate', [
                            'q' => $text,
                            'source' => $source,
                            'target' => $target,
                            'format' => 'text',
                        ]);
                }

                return $requests;
            });
        } catch (\Throwable $exception) {
            throw new RuntimeException('Translation providers are temporarily unavailable.', previous: $exception);
        }

        $results = [];
        foreach ($texts as $index => $text) {
            $response = $responses[(string) $index] ?? null;
            $translation = $response?->json('translatedText');
            if (! $response || ! $response->successful() || ! is_string($translation) || trim($translation) === '') {
                throw new RuntimeException('Translation providers are temporarily unavailable.');
            }
            $results[] = trim($translation);
        }

        return $results;
    }

    private function containsArabic(string $text): bool
    {
        return preg_match('/[\x{0600}-\x{06FF}\x{0750}-\x{077F}\x{FB50}-\x{FDFF}\x{FE70}-\x{FEFF}]/u', $text) === 1;
    }
}
