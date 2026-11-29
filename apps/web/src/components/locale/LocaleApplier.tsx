"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "next/navigation";
import { translateUiText } from "@/i18n/translate";

const TEXT_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);

type TextNodeMap = WeakMap<Text, string>;
type AttributeMap = WeakMap<Element, Map<string, string>>;

function withWhitespace(original: string, replacement: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? "";
  const trailing = original.match(/\s*$/)?.[0] ?? "";
  return `${leading}${replacement}${trailing}`;
}

function shouldSkip(node: Node): boolean {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  if (!element) return true;
  if (SKIP_TAGS.has(element.tagName)) return true;
  return !!element.closest("[data-i18n-ignore]");
}

/**
 * Applies the English dictionary to UI copy that is authored inline across
 * the existing component tree. Arabic is always restored from the captured
 * originals, so switching back is lossless.
 */
export function LocaleApplier() {
  const locale = useLocale();
  const pathname = usePathname();
  const textOriginals = useRef<TextNodeMap>(new WeakMap());
  const attributeOriginals = useRef<AttributeMap>(new WeakMap());
  const applying = useRef(false);
  const pending = useRef(false);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;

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
              const translated = translateUiText(original, locale);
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
            const next = translateUiText(original, locale);
            if (element.getAttribute(attribute) !== next) element.setAttribute(attribute, next);
          }
        }
      } finally {
        applying.current = false;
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

    schedule();

    return () => {
      observer.disconnect();
      if (frame.current !== null) window.clearTimeout(frame.current);
      frame.current = null;
    };
  }, [locale, pathname]);

  return null;
}
