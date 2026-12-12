"use client";

import { useEffect, useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import arabicMessages from "@/messages/ar.json";
import englishMessages from "@/messages/en.json";
import { isAppLocale, LOCALE_CHANGE_EVENT, type AppLocale } from "@/i18n/config";

/** Keep client next-intl consumers synchronized with an immediate locale switch. */
export function LocaleClientProvider({
  initialLocale,
  children,
}: {
  initialLocale: AppLocale;
  children: React.ReactNode;
}) {
  const [locale, setLocale] = useState<AppLocale>(initialLocale);

  useEffect(() => {
    const onLocaleChange = (event: Event) => {
      const requested = (event as CustomEvent<{ locale?: string }>).detail?.locale;
      if (isAppLocale(requested)) setLocale(requested);
    };
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
    return () => window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }, []);

  const messages = locale === "ar" ? arabicMessages : englishMessages;
  return <NextIntlClientProvider locale={locale} messages={messages}>{children}</NextIntlClientProvider>;
}
