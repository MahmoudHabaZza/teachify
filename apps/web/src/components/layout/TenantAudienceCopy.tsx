"use client";

import { useEffect } from "react";
import { adaptGeomaticsText } from "@/lib/tenant-copy";

const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt"] as const;
const IGNORED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT"]);

/**
 * Tenant-specific terminology layer for Geo Top (GIS / surveying engineers).
 * Runs after hydration so SSR markup stays identical for React, then keeps
 * dynamically rendered copy in sync as React updates the DOM.
 */
export function TenantAudienceCopy({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    let scheduled = false;

    const apply = () => {
      scheduled = false;
      document.title = adaptGeomaticsText(document.title);

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!parent || IGNORED_TAGS.has(parent.tagName)) continue;
        if (parent.closest("[data-tenant-copy-ignore], [contenteditable='true']")) continue;
        const original = node.nodeValue;
        if (!original) continue;
        const adapted = adaptGeomaticsText(original);
        if (adapted !== original) node.nodeValue = adapted;
      }

      for (const element of document.body.querySelectorAll<HTMLElement>(
        "[placeholder], [aria-label], [title], [alt]",
      )) {
        if (element.closest("[data-tenant-copy-ignore]")) continue;
        for (const attr of ATTRIBUTES) {
          const original = element.getAttribute(attr);
          if (!original) continue;
          const adapted = adaptGeomaticsText(original);
          if (adapted !== original) element.setAttribute(attr, adapted);
        }
      }
    };

    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(apply);
    };

    apply();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRIBUTES],
    });
    return () => observer.disconnect();
  }, [enabled]);

  return null;
}
