export const locales = ["ar", "en"] as const;
export type AppLocale = (typeof locales)[number];

export const defaultLocale: AppLocale = "ar";
export const LOCALE_COOKIE = "teachify-locale";

/** True when dir="rtl" should be used for the given locale. */
export function isRtl(locale: AppLocale | string): boolean {
  return locale === "ar";
}

export function isAppLocale(value: string | undefined | null): value is AppLocale {
  return !!value && (locales as readonly string[]).includes(value);
}

/** Persists the preference for server rendering; no locale prefix in URLs. */
export function persistLocale(locale: AppLocale): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = locale;
  document.documentElement.dir = isRtl(locale) ? "rtl" : "ltr";
  document.documentElement.dataset.locale = locale;
}
