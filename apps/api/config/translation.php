<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Automatic content translation
    |--------------------------------------------------------------------------
    |
    | Tenant content (courses, posts, services, settings...) is authored in
    | Arabic and translated on demand when a visitor switches to English.
    | Every result is cached in `content_translations`, so a string is only
    | paid for once regardless of how many visitors read it.
    |
    | provider:
    |   auto    -> DeepL when a key exists, then OpenAI, then Google (free).
    |   google  -> Free Google web endpoint, no key required.
    |   deepl   -> Requires DEEPL_API_KEY (best for European languages).
    |   openai  -> Requires OPENAI_API_KEY (best for tone/context aware copy).
    |
    */

    'provider' => env('TRANSLATE_PROVIDER', 'auto'),

    'source' => env('TRANSLATE_SOURCE', 'ar'),
    'target' => env('TRANSLATE_TARGET', 'en'),

    // Skip strings shorter than this; single characters and punctuation carry
    // no meaning worth an API round-trip.
    'min_length' => (int) env('TRANSLATE_MIN_LENGTH', 2),

    'batch' => [
        'size' => (int) env('TRANSLATE_BATCH_SIZE', 40),
        'chars' => (int) env('TRANSLATE_BATCH_CHARS', 6000),
    ],

    'google' => [
        // Batch endpoint accepts several `q` values in one request and returns
        // a JSON array in the same order.
        'batch_endpoint' => env('TRANSLATE_GOOGLE_BATCH_ENDPOINT', 'https://translate.googleapis.com/translate_a/t'),
        // Single endpoint is used for long paragraphs that would not fit in a
        // GET URL.
        'endpoint' => env('TRANSLATE_GOOGLE_ENDPOINT', 'https://translate.googleapis.com/translate_a/single'),
        'timeout' => (int) env('TRANSLATE_GOOGLE_TIMEOUT', 12),
        'concurrency' => (int) env('TRANSLATE_GOOGLE_CONCURRENCY', 4),
        // Keep the generated GET URL comfortably below common proxy limits.
        'max_url_chars' => (int) env('TRANSLATE_GOOGLE_MAX_URL_CHARS', 6000),
        // Longer strings go through the single endpoint, chunked by sentence.
        'long_text_threshold' => (int) env('TRANSLATE_GOOGLE_LONG_TEXT', 1200),
        // The free endpoint is undocumented; a browser-like UA keeps it stable.
        'user_agent' => env(
            'TRANSLATE_GOOGLE_USER_AGENT',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36'
        ),
        // Google accepts roughly 5k characters per single request.
        'max_chars' => (int) env('TRANSLATE_GOOGLE_MAX_CHARS', 4800),
    ],

    'openai' => [
        'key' => env('OPENAI_API_KEY'),
        'base_url' => rtrim((string) env('OPENAI_BASE_URL', 'https://api.openai.com/v1'), '/'),
        'model' => env('TRANSLATE_OPENAI_MODEL', env('OPENAI_MODEL', 'gpt-4o-mini')),
        'timeout' => (int) env('TRANSLATE_OPENAI_TIMEOUT', 60),
        'max_chars' => (int) env('TRANSLATE_OPENAI_MAX_CHARS', 12000),
    ],

    'deepl' => [
        'key' => env('DEEPL_API_KEY'),
        'endpoint' => env('TRANSLATE_DEEPL_ENDPOINT', 'https://api-free.deepl.com/v2/translate'),
        'timeout' => (int) env('TRANSLATE_DEEPL_TIMEOUT', 30),
    ],

];
