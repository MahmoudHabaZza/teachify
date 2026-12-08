<?php

namespace App\Services\Translation;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class LibreTranslateService
{
    private const MAX_BATCH_SIZE = 64;

    /**
     * @param  list<string>  $texts
     * @return list<string>
     */
    public function translateArabicToEnglish(array $texts, int $tenantScope): array
    {
        if ($texts === []) {
            return [];
        }

        $unique = [];
        foreach ($texts as $text) {
            if ($this->containsArabic($text)) {
                $unique[$this->hash($text)] = $text;
            }
        }

        if ($unique === []) {
            return $texts;
        }

        $translations = $this->cachedTranslations(array_keys($unique), $tenantScope);
        $missing = array_diff_key($unique, $translations);

        foreach (array_chunk($missing, self::MAX_BATCH_SIZE, true) as $chunk) {
            $translations += $this->translateChunk($chunk, $tenantScope);
        }

        return array_map(fn (string $text): string => $translations[$this->hash($text)] ?? $text, $texts);
    }

    /** @param list<string> $hashes @return array<string, string> */
    private function cachedTranslations(array $hashes, int $tenantScope): array
    {
        $rows = DB::table('translation_cache')
            ->where('tenant_scope', $tenantScope)
            ->where('target_locale', 'en')
            ->whereIn('source_hash', $hashes)
            ->get(['source_hash', 'translated_text']);

        $result = [];
        foreach ($rows as $row) {
            $result[$row->source_hash] = $row->translated_text;
        }

        return $result;
    }

    /** @param array<string, string> $chunk Hash => source text. @return array<string, string> */
    private function translateChunk(array $chunk, int $tenantScope): array
    {
        $baseUrl = rtrim((string) config('services.libretranslate.url', 'http://127.0.0.1:5000'), '/');
        try {
            $response = Http::timeout((int) config('services.libretranslate.timeout', 60))
                ->post($baseUrl.'/translate', [
                    'q' => array_values($chunk),
                    'source' => 'ar',
                    'target' => 'en',
                    'format' => 'text',
                ]);
        } catch (\Throwable $exception) {
            throw new RuntimeException('Self-hosted translation service is unavailable.', previous: $exception);
        }

        if (! $response->successful()) {
            throw new RuntimeException('Self-hosted translation service is unavailable.');
        }

        $results = $response->json('translatedText');
        if (! is_array($results) || count($results) !== count($chunk)) {
            throw new RuntimeException('Self-hosted translation service returned an incomplete batch.');
        }

        $now = now();
        $rows = [];
        $translated = [];
        $hashes = array_keys($chunk);
        $texts = array_values($chunk);

        foreach ($results as $index => $value) {
            $value = is_string($value) ? trim($value) : '';
            if ($value === '') {
                $value = $texts[$index];
            }

            $hash = $hashes[$index];
            $translated[$hash] = $value;
            $rows[] = [
                'tenant_scope' => $tenantScope,
                'source_hash' => $hash,
                'target_locale' => 'en',
                'translated_text' => $value,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        DB::table('translation_cache')->upsert(
            $rows,
            ['tenant_scope', 'source_hash', 'target_locale'],
            ['translated_text', 'updated_at'],
        );

        return $translated;
    }

    private function containsArabic(string $text): bool
    {
        return preg_match('/[\x{0600}-\x{06FF}\x{0750}-\x{077F}\x{FB50}-\x{FDFF}\x{FE70}-\x{FEFF}]/u', $text) === 1;
    }

    private function hash(string $text): string
    {
        return hash('sha256', $text);
    }
}
