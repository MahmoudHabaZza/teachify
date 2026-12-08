# Automatic content translation (Arabic → English)

## What it does

Teachers only ever type content in Arabic. When a visitor switches the site to
English, every Arabic string that appears on the page is translated to English
automatically — including:

- course titles, descriptions, modules, sections and lessons
- blog posts and comments rendered on the page
- services, news, about/footer/legal settings
- categories, tags, subjects, educational stages
- teacher-authored labels, buttons and tooltips
- the browser tab title

No duplicate English columns, no second form, and no "translate" button.

## How it works

1. `apps/web/src/components/locale/LocaleApplier.tsx` already walks the DOM and
   applies the curated UI dictionary (`messages/ui-dictionary.json`).
2. Arabic strings that are still untranslated after that pass are collected and
   batched (maximum 60 strings / request) to
   `POST /api/v1/public/translate`.
3. `App\Services\Translation\TranslationService` looks each string up in the
   `content_translations` table. Only strings that were never seen before are
   sent to the provider.
4. Translations are stored in `content_translations` (unique per source hash +
   target locale) and also cached in `localStorage`, so repeat visits and other
   visitors are instant.
5. When the visitor switches back to Arabic the original text nodes are
   restored from the DOM snapshots taken before translation.

Editable surfaces are intentionally skipped: `contenteditable` (rich text
editors), form values, `<textarea>`, `<code>` and `<pre>`. That keeps teacher
editing and code samples untouched.

## Providers

`TRANSLATE_PROVIDER` controls the engine:

| Value    | Requirement            | Notes                                              |
|----------|------------------------|----------------------------------------------------|
| `auto`   | none                   | Picks DeepL → OpenAI → Google, in that order.      |
| `google` | none                   | Free, keyless, no setup. Good general quality.     |
| `deepl`  | `DEEPL_API_KEY`        | Official API, consistent terminology.              |
| `openai` | `OPENAI_API_KEY`       | Best for marketing tone and context-aware copy.    |

For the most "native English copywriter" result set `TRANSLATE_PROVIDER=openai`
and provide `OPENAI_API_KEY`. The model defaults to `gpt-4o-mini` and can be
changed with `TRANSLATE_OPENAI_MODEL`.

## Operational notes

- Run `php artisan migrate` once to create `content_translations`.
- Translations are global (not per tenant) because identical Arabic strings are
  translated identically, which maximizes cache hits.
- The public endpoint is throttled (`180/min`) and rejects payloads above
  60,000 characters.
- If a provider is unreachable the page keeps the Arabic text and retries on a
  later visit; a failure never breaks rendering.
- Search engine crawlers still receive the server-rendered Arabic HTML. If
  English SEO becomes a requirement, the next step is to add a `lang=en`
  parameter to the public endpoints and translate server-side before render.

## Configuration

See `apps/api/config/translation.php` for every knob (timeouts, batch size,
concurrency). Defaults work with zero configuration.
