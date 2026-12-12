# Automatic Arabic to English translation

When a visitor switches to English, `LocaleApplier` first uses the curated UI dictionary. Remaining Arabic text is sent in batches to `POST /api/v1/public/translate`.

`TranslationService` checks the shared `content_translations` cache, then sends only missing text to Google's public batch translation endpoint in parallel requests. Long paragraphs are split at sentence and word boundaries so they fit in a request and their translated chunks are reassembled. Results are cached in the database and browser; old cache entries from the previous low-quality provider are ignored and refreshed.

If Google is temporarily unavailable, the server falls back to the self-hosted LibreTranslate endpoint. Repeated strings are served from cache immediately. The page continues showing Arabic while uncached English text is being fetched.

This is a no-key, no-direct-API-charge setup. Google's web endpoint is not the documented Cloud Translation API and has no service-level guarantee; the local model is the fallback. For guaranteed service or human-level copywriting quality, a managed paid translation provider or editorial review is required.

The endpoint is throttled and validates request size in `PublicTranslationController`. Database setup is included in the `content_translations` migration.
