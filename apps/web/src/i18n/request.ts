import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isAppLocale, LOCALE_COOKIE } from "./config";

export { defaultLocale, isAppLocale, locales, LOCALE_COOKIE } from "./config";
export type { AppLocale } from "./config";

/** Reads the persisted language preference without touching URL routes. */
export async function getLocaleFromCookie() {
  const cookieStore = await cookies();
  // Prefer the newest value if old host-only and shared-domain cookies coexist.
  const value = cookieStore.getAll(LOCALE_COOKIE).at(-1)?.value;
  return isAppLocale(value) ? value : defaultLocale;
}

export default getRequestConfig(async () => {
  const locale = await getLocaleFromCookie();
  const messages = (await import(`../messages/${locale}.json`)).default;

  return {
    locale,
    messages,
  };
});
