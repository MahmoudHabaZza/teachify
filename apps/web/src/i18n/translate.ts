import dictionary from "@/messages/ui-dictionary.json";
import { defaultLocale, isAppLocale, LOCALE_COOKIE, type AppLocale } from "./config";

const translations = dictionary as Record<string, string>;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Longest-first index used for strings that mix translated copy with dynamic
 * values or sibling JSX text nodes (e.g. `{siteName} — Arabic tagline`).
 */
const fragmentEntries = Object.entries(translations)
  .map(([key, value]) => [key.replace(/…/g, "...").replace(/\s+/g, " ").trim(), value] as const)
  .filter(([key]) => key.length >= 4 && ARABIC.test(key))
  .sort((a, b) => b[0].length - a[0].length);

const fragmentCache = new Map<string, string>();

export function normalizeUiText(value: string): string {
  return value.replace(/…/g, "...").replace(/\s+/g, " ").trim();
}

export function translateUiText(value: string, locale: string): string {
  if (locale !== "en" || !value.trim()) return value;

  const normalized = normalizeUiText(value);
  const exact = translations[normalized] ?? translations[value];
  if (exact) return exact;

  const cached = fragmentCache.get(value);
  if (cached !== undefined) return cached;

  let working = normalized;
  let changed = false;
  for (const [key, replacement] of fragmentEntries) {
    if (key.length > working.length || !working.includes(key)) continue;
    working = working.split(key).join(replacement);
    changed = true;
  }

  const result = changed ? working : value;
  fragmentCache.set(value, result);
  return result;
}

/** Current locale from the server-rendered document, with a cookie fallback. */
export function currentClientLocale(): AppLocale {
  if (typeof document === "undefined") return defaultLocale;
  const fromDocument = document.documentElement.dataset.locale;
  if (isAppLocale(fromDocument)) return fromDocument;
  const fromCookie = document.cookie
    .match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=(ar|en)(?:;|$)`))?.[1];
  return isAppLocale(fromCookie) ? fromCookie : defaultLocale;
}
