"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Languages } from "lucide-react";
import {
  isAppLocale,
  LOCALE_COOKIE,
  persistLocale,
  type AppLocale,
} from "@/i18n/config";
import { cn } from "@/lib/cn";

interface LocaleSwitcherProps {
  compact?: boolean;
  className?: string;
  buttonClassName?: string;
}

function readDocumentLocale(): AppLocale {
  if (typeof document === "undefined") return "ar";
  const fromDocument = isAppLocale(document.documentElement.dataset.locale)
    ? document.documentElement.dataset.locale
    : undefined;
  if (fromDocument) return fromDocument;
  const fromCookie = document.cookie
    .match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=(ar|en)(?:;|$)`))?.[1];
  return isAppLocale(fromCookie) ? fromCookie : "ar";
}

/**
 * Cookie-based language switcher. It keeps the current URL and lets the root
 * server layout rebuild messages/direction on refresh.
 */
export function LocaleSwitcher({
  compact = false,
  className,
  buttonClassName,
}: LocaleSwitcherProps) {
  const router = useRouter();
  const [locale, setLocale] = useState<AppLocale>("ar");
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocale(readDocumentLocale());
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const choose = useCallback(
    (next: AppLocale) => {
      setOpen(false);
      if (next === locale) return;
      setLocale(next);
      document.documentElement.classList.add("locale-switching");
      if (next === "en") document.documentElement.classList.add("locale-initializing");
      else document.documentElement.classList.remove("locale-initializing");
      persistLocale(next);
      window.dispatchEvent(new CustomEvent("teachify:locale-change", { detail: { locale: next } }));
      window.setTimeout(() => {
        document.documentElement.classList.remove("locale-switching");
      }, 130);
      startTransition(() => router.refresh());
    },
    [locale, router],
  );

  const currentLabel = locale === "ar" ? "العربية" : "English";

  return (
    <div
      ref={rootRef}
      data-i18n-ignore=""
      data-locale-switcher=""
      className={cn("relative shrink-0", className)}
    >
      <button
        type="button"
        aria-label={locale === "ar" ? "اللغة" : "Language"}
        aria-haspopup="menu"
        aria-expanded={open}
        title={locale === "ar" ? "تغيير اللغة" : "Change language"}
        disabled={pending}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-studio-border/70 bg-studio-glass-toolbar-soft px-2.5 text-xs font-medium text-studio-glass-toolbar-fg transition-colors hover:bg-studio-glass-toolbar-soft-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-ring disabled:opacity-60",
          compact && "h-9 w-9 px-0",
          buttonClassName,
        )}
      >
        <Languages className="h-4 w-4" aria-hidden="true" />
        {!compact && <span className="hidden sm:inline">{currentLabel}</span>}
        {!compact && <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 top-full z-[120] mt-2 w-40 overflow-hidden rounded-xl border border-studio-border bg-studio-glass-floating p-1 text-studio-fg shadow-xl backdrop-blur-xl"
        >
          {(["ar", "en"] as const).map((option) => {
            const label = option === "ar" ? "العربية" : "English";
            const active = option === locale;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => choose(option)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-studio-accent-soft",
                  active && "bg-studio-accent-soft text-studio-accent-fg",
                )}
              >
                <span>{label}</span>
                {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
