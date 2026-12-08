"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "next/navigation";
import { translateUiText } from "@/i18n/translate";
import {
  getAutoTranslation,
  hasArabic,
  queueAutoTranslation,
  subscribeAutoTranslation,
} from "@/i18n/auto-translate";

const TEXT_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "CODE",
  "PRE",
  "KBD",
  "SAMP",
]);

// Apply already-cached translations before the browser paints hydrated content.
// Keep the server render effect-free; React runs this as a layout effect only in
// the browser, immediately after hydration.
const useImmediateEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type TextNodeMap = WeakMap<Text, string>;
type AttributeMap = WeakMap<Element, Map<string, string>>;
type TitleState = { original: string; translated: string | null };

function withWhitespace(original: string, replacement: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? "";
  const trailing = original.match(/\s*$/)?.[0] ?? "";
  return `${leading}${replacement}${trailing}`;
}

function isEditable(element: Element): boolean {
  const editable = element.closest("[contenteditable]");
  if (!editable) return false;
  return editable.getAttribute("contenteditable") !== "false";
}

function shouldSkip(node: Node): boolean {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  if (!element) return true;
  if (SKIP_TAGS.has(element.tagName)) return true;
  if (isEditable(element)) return true;
  return !!element.closest("[data-i18n-ignore]");
}

/**
 * Applies the English dictionary to UI copy that is authored inline across
 * the existing component tree, then asks the API to translate tenant content
 * (courses, posts, services, settings...) that is only authored in Arabic.
 * Arabic is always restored from the captured originals, so switching back is
 * lossless.
 */
export function LocaleApplier() {
  const locale = useLocale();
  const pathname = usePathname();
  const textOriginals = useRef<TextNodeMap>(new WeakMap());
  const attributeOriginals = useRef<AttributeMap>(new WeakMap());
  const titleState = useRef<TitleState | null>(null);
  const applying = useRef(false);
  const pending = useRef(false);
  const frame = useRef<ReturnType<typeof setTimeout> | null>(null);

  useImmediateEffect(() => {
    if (typeof document === "undefined") return;

    const unresolved = new Set<string>();
    const root = document.documentElement;
    let gateTimer: ReturnType<typeof setTimeout> | null = null;
    const releaseGate = () => {
      if (gateTimer !== null) clearTimeout(gateTimer);
      gateTimer = null;
      root.classList.remove("locale-initializing");
    };
    const holdGate = () => {
      if (locale !== "en") {
        releaseGate();
        return;
      }
      root.classList.add("locale-initializing");
      if (gateTimer !== null) clearTimeout(gateTimer);
      gateTimer = setTimeout(releaseGate, 2200);
    };

    /**
     * Dictionary first (fast, curated). If the string still contains Arabic,
     * use a cached machine translation or queue it for the API.
     */
    const resolveText = (original: string): string => {
      const translated = translateUiText(original, locale);
      if (locale !== "en" || !hasArabic(translated)) return translated;

      const auto = getAutoTranslation(original);
      if (auto) return auto;

      const trimmed = original.trim();
      if (trimmed) unresolved.add(trimmed);
      return translated;
    };

    const applyTitle = () => {
      const current = document.title;
      if (!current) return;

      const stored = titleState.current;

      if (locale !== "en") {
        if (stored?.translated && current === stored.translated) {
          document.title = stored.original;
        }
        titleState.current = null;
        return;
      }

      if (stored?.translated && current === stored.translated) return;

      const source =
        stored && (current === stored.original || current === stored.translated)
          ? stored.original
          : current;

      const translated = resolveText(source);
      titleState.current = {
        original: source,
        translated: translated !== source ? translated : null,
      };

      if (translated !== source) {
        document.title = translated;
      }
    };

    const apply = () => {
      frame.current = null;
      applying.current = true;
      pending.current = false;

      try {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node: Node | null = walker.nextNode();

        while (node) {
          if (!shouldSkip(node)) {
            const textNode = node as Text;
            const original = textOriginals.current.get(textNode) ?? textNode.nodeValue ?? "";
            if (original.trim()) {
              const translated = resolveText(original);
              const next = translated !== original ? withWhitespace(original, translated) : original;
              if (textNode.nodeValue !== next) textNode.nodeValue = next;
              if (!textOriginals.current.has(textNode)) textOriginals.current.set(textNode, original);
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
            const original = stored.get(attribute) ?? current;
            stored.set(attribute, original);
            const next = resolveText(original);
            if (element.getAttribute(attribute) !== next) element.setAttribute(attribute, next);
          }
        }

        applyTitle();
      } finally {
        applying.current = false;
      }

      if (unresolved.size > 0) {
        holdGate();
        queueAutoTranslation(unresolved);
        unresolved.clear();
      } else {
        releaseGate();
      }

      // A mutation that landed while we were walking the DOM must not be
      // lost: queue one more pass once the current pass has finished.
      if (pending.current) schedule();
    };

    // `requestAnimationFrame` is paused in background tabs, which left the
    // first (and any streamed) copy untranslated. A zero-delay timeout keeps
    // the applier working regardless of tab visibility.
    const schedule = () => {
      if (applying.current) {
        pending.current = true;
        return;
      }
      if (frame.current !== null) return;
      frame.current = setTimeout(apply, 0);
    };

    const observer = new MutationObserver(() => {
      if (locale === "en") holdGate();
      schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TEXT_ATTRIBUTES],
    });

    // Re-run as soon as a batch of API translations arrives.
    const unsubscribe = subscribeAutoTranslation(schedule);

    // Run the cache and UI dictionary pass synchronously before the first
    // visible frame. Network misses keep the English loading veil in place.
    apply();

    return () => {
      observer.disconnect();
      unsubscribe();
      if (gateTimer !== null) clearTimeout(gateTimer);
      if (frame.current !== null) clearTimeout(frame.current);
      frame.current = null;
    };
  }, [locale, pathname]);

  return null;
}
