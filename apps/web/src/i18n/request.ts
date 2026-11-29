import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isAppLocale, LOCALE_COOKIE } from "./config";

export { defaultLocale, isAppLocale, locales, LOCALE_COOKIE } from "./config";
export type { AppLocale } from "./config";

/** Reads the persisted language preference without touching URL routes. */
export async function getLocaleFromCookie() {
  const cookieStore = await cookies();
  const value = cookieStore.get(LOCALE_COOKIE)?.value;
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
