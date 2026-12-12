"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "next/navigation";
import { api } from "@/services/api/axios";
import { currentClientLocale, translateUiText } from "@/i18n/translate";

const TEXT_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const BATCH_SIZE = 48;
const MAX_BATCH_CHARACTERS = 20000;
const dynamicTranslationCache = new Map<string, string>();

function cacheTranslation(key: string, value: string): void {
  if (!dynamicTranslationCache.has(key) && dynamicTranslationCache.size >= 3000) {
    const oldestKey = dynamicTranslationCache.keys().next().value;
    if (oldestKey) dynamicTranslationCache.delete(oldestKey);
  }
  dynamicTranslationCache.set(key, value);
}

interface TextOriginal {
  original: string;
  lastApplied: string;
}

interface AttributeOriginal {
  original: string;
  lastApplied: string;
}

interface PendingTarget {
  cacheKey: string;
  apply: (translation: string) => void;
  isCurrent: () => boolean;
}

function withWhitespace(original: string, replacement: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? "";
  const trailing = original.match(/\s*$/)?.[0] ?? "";
  return `${leading}${replacement}${trailing}`;
}

function shouldSkip(node: Node): boolean {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  if (!element) return true;
  if (SKIP_TAGS.has(element.tagName)) return true;
  return !!element.closest(
    '[data-i18n-ignore], [data-no-auto-translate], [contenteditable="true"], [translate="no"]',
  );
}

/**
 * Keeps the curated UI dictionary as the first choice and automatically
 * translates any remaining Arabic text through the server translation cache.
 * Text entered in form controls and rich text editors is never submitted.
 */
export function LocaleApplier() {
  const locale = useLocale();
  const pathname = usePathname();
  const textOriginals = useRef<WeakMap<Text, TextOriginal>>(new WeakMap());
  const attributeOriginals = useRef<WeakMap<Element, Map<string, AttributeOriginal>>>(new WeakMap());
  const applying = useRef(false);
  const pending = useRef(false);
  const frame = useRef<number | null>(null);
  const translationUnavailable = useRef(false);
  const batchInFlight = useRef(false);
  const pendingTranslations = useRef<Map<string, PendingTarget[]>>(new Map());
  const abortController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const queueTranslation = (source: string, target: PendingTarget) => {
      const normalized = source.trim();
      if (!normalized || normalized.length > 12000 || !ARABIC.test(normalized)) return;

      const cached = dynamicTranslationCache.get(normalized);
      if (cached) {
        cacheTranslation(target.cacheKey, cached);
        target.apply(cached);
        return;
      }

      const targets = pendingTranslations.current.get(normalized) ?? [];
      targets.push(target);
      pendingTranslations.current.set(normalized, targets);
    };

    const flushTranslations = async () => {
      if (
        currentClientLocale() !== "en" ||
        translationUnavailable.current ||
        batchInFlight.current ||
        pendingTranslations.current.size === 0
      ) return;

      const batch: Array<[string, PendingTarget[]]> = [];
      let batchCharacters = 0;
      for (const entry of pendingTranslations.current.entries()) {
        if (batch.length >= BATCH_SIZE) break;
        const [source] = entry;
        if (batch.length > 0 && batchCharacters + source.length > MAX_BATCH_CHARACTERS) break;
        batch.push(entry);
        batchCharacters += source.length;
      }
      for (const [source] of batch) pendingTranslations.current.delete(source);
      batchInFlight.current = true;
      abortController.current = new AbortController();

      try {
        const response = await api.post(
          "/translation/batch",
          { target_locale: "en", texts: batch.map(([source]) => source) },
          { signal: abortController.current.signal, timeout: 20000 },
        );
        const translations = response.data?.data?.translations;
        if (!Array.isArray(translations) || translations.length !== batch.length) {
          throw new Error("Invalid translation response.");
        }

        translations.forEach((value: unknown, index: number) => {
          if (typeof value !== "string" || !value) return;
          const entry = batch[index];
          if (!entry) return;
          const [source, targets] = entry;
          cacheTranslation(source, value);
          for (const target of targets) {
            cacheTranslation(target.cacheKey, value);
            if (target.isCurrent()) target.apply(value);
          }
        });
      } catch (error) {
        if (!abortController.current?.signal.aborted) {
          // Avoid retrying on every DOM mutation when the provider is not
          // configured or temporarily unavailable. Refreshing the page retries.
          translationUnavailable.current = true;
          pendingTranslations.current.clear();
          console.warn("Automatic content translation is unavailable.", error);
        }
      } finally {
        batchInFlight.current = false;
        abortController.current = null;
        if (pendingTranslations.current.size > 0 && !translationUnavailable.current) {
          window.setTimeout(flushTranslations, 0);
        }
      }
    };

    const apply = () => {
      frame.current = null;
      applying.current = true;
      pending.current = false;
      const activeLocale = currentClientLocale();

      try {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node: Node | null = walker.nextNode();

        while (node) {
          if (!shouldSkip(node)) {
            const textNode = node as Text;
            const current = textNode.nodeValue ?? "";
            let record = textOriginals.current.get(textNode);
            if (!record) {
              record = { original: current, lastApplied: current };
              textOriginals.current.set(textNode, record);
            } else if (current !== record.lastApplied) {
              // React may reuse a text node for new dynamic data. Capture the
              // new source instead of reapplying a translation for old content.
              record.original = current;
              record.lastApplied = current;
            }

            if (record.original.trim()) {
              const dictionaryValue = translateUiText(record.original, activeLocale);
              const translated = activeLocale === "en" && ARABIC.test(dictionaryValue)
                ? dynamicTranslationCache.get(record.original.trim())
                : undefined;
              const next = translated
                ? withWhitespace(record.original, translated)
                : dictionaryValue !== record.original
                  ? withWhitespace(record.original, dictionaryValue)
                  : record.original;

              record.lastApplied = next;
              if (textNode.nodeValue !== next) textNode.nodeValue = next;

              if (activeLocale === "en" && ARABIC.test(dictionaryValue) && !translated) {
                const source = record.original;
                queueTranslation(dictionaryValue, {
                  cacheKey: source.trim(),
                  isCurrent: () => textOriginals.current.get(textNode)?.original === source,
                  apply: (value) => {
                    const latest = textOriginals.current.get(textNode);
                    if (!latest || latest.original !== source) return;
                    const nextValue = withWhitespace(source, value);
                    latest.lastApplied = nextValue;
                    textNode.nodeValue = nextValue;
                  },
                });
              }
            }
          }
          node = walker.nextNode();
        }

        for (const element of document.querySelectorAll<Element>("*")) {
          if (shouldSkip(element)) continue;
          let stored = attributeOriginals.current.get(element);
          if (!stored) {
            stored = new Map();
            attributeOriginals.current.set(element, stored);
          }

          for (const attribute of TEXT_ATTRIBUTES) {
            const current = element.getAttribute(attribute);
            if (!current) continue;
            let record = stored.get(attribute);
            if (!record) {
              record = { original: current, lastApplied: current };
              stored.set(attribute, record);
            } else if (current !== record.lastApplied) {
              record.original = current;
              record.lastApplied = current;
            }

            const original = record.original;
            const dictionaryValue = translateUiText(original, activeLocale);
            const cached = activeLocale === "en" && ARABIC.test(dictionaryValue)
              ? dynamicTranslationCache.get(original.trim())
              : undefined;
            const next = cached ?? dictionaryValue;
            record.lastApplied = next;
            if (current !== next) element.setAttribute(attribute, next);

            if (activeLocale === "en" && ARABIC.test(dictionaryValue) && !cached) {
              queueTranslation(dictionaryValue, {
                cacheKey: original.trim(),
                isCurrent: () => attributeOriginals.current.get(element)?.get(attribute)?.original === original,
                apply: (value) => {
                  const latest = attributeOriginals.current.get(element)?.get(attribute);
                  if (!latest || latest.original !== original) return;
                  latest.lastApplied = value;
                  element.setAttribute(attribute, value);
                },
              });
            }
          }
        }
      } finally {
        applying.current = false;
      }

      if (pending.current) schedule();
      if (currentClientLocale() === "en") void flushTranslations();
    };

    const schedule = () => {
      if (applying.current) {
        pending.current = true;
        return;
      }
      if (frame.current !== null) return;
      frame.current = window.setTimeout(apply, 0);
    };

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TEXT_ATTRIBUTES],
    });

    const onLocaleChange = () => schedule();
    window.addEventListener("teachify:locale-change", onLocaleChange);

    schedule();

    return () => {
      observer.disconnect();
      window.removeEventListener("teachify:locale-change", onLocaleChange);
      abortController.current?.abort();
      if (frame.current !== null) window.clearTimeout(frame.current);
      frame.current = null;
    };
  }, [locale, pathname]);

  return null;
}
