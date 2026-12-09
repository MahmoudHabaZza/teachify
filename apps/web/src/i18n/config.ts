export const locales = ["ar", "en"] as const;
export type AppLocale = (typeof locales)[number];

export const defaultLocale: AppLocale = "ar";
export const LOCALE_COOKIE = "teachify-locale";
export const LOCALE_CHANGE_EVENT = "teachify:locale-change";

/** True when dir="rtl" should be used for the given locale. */
export function isRtl(locale: AppLocale | string): boolean {
  return locale === "ar";
}

export function isAppLocale(value: string | undefined | null): value is AppLocale {
  return !!value && (locales as readonly string[]).includes(value);
}

/** Share preferences across platform and tenant subdomains when possible. */
export function preferenceCookieDomain(): string {
  if (typeof window === "undefined") return "";

  const baseDomain = (process.env.NEXT_PUBLIC_APP_BASE_DOMAIN ?? "").trim().toLowerCase();
  const hostname = window.location.hostname.toLowerCase();
  if (!baseDomain || (hostname !== baseDomain && !hostname.endsWith(`.${baseDomain}`))) return "";

  return `; domain=.${baseDomain}`;
}

/** Persists the preference for server rendering; no locale prefix in URLs. */
export function persistLocale(locale: AppLocale): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  const domain = preferenceCookieDomain();
  // Clear both scopes so stale host-only or shared-domain values cannot win.
  document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
  if (domain) {
    document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0; samesite=lax${domain}${secure}`;
  }
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax${domain}${secure}`;
  const root = document.documentElement;
  root.lang = locale;
  root.dir = isRtl(locale) ? "rtl" : "ltr";
  root.dataset.locale = locale;

  // Match the server-selected fallback font immediately. A tenant's explicit
  // font remains unchanged across locales.
  if (root.dataset.tenantFont !== "true") {
    root.style.setProperty(
      "--font-sans",
      locale === "en"
        ? 'var(--font-inter-local), "Inter", "system-ui", "sans-serif"'
        : 'var(--font-cairo-local), "Cairo", "system-ui", "sans-serif"',
    );
    root.style.setProperty(
      "--font-display",
      locale === "en"
        ? 'var(--font-inter-local), "Inter", "system-ui", "sans-serif"'
        : 'var(--font-almarai-local), "Almarai", "system-ui", "sans-serif"',
    );
  }
}
