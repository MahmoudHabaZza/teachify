"use client";

import { useEffect } from "react";
import { safeBrowserStorage } from "@/lib/safe-storage";

const CLEANUP_VERSION = "2026-12-07-bunny-billing-api-v3";
const CLEANUP_STORAGE_KEY = "teachify:pwa-cleanup-version";
const CLEANUP_QUERY_KEY = "__pwa_refresh";

function isInstalledPwa(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Remove stale installed-app workers/caches once; this app ships no SW today. */
export function PwaUpdateBridge() {
  useEffect(() => {
    if (!isInstalledPwa()) return;

    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.get(CLEANUP_QUERY_KEY) === CLEANUP_VERSION) {
      currentUrl.searchParams.delete(CLEANUP_QUERY_KEY);
      window.history.replaceState(null, "", currentUrl.toString());
      safeBrowserStorage.setItem(CLEANUP_STORAGE_KEY, CLEANUP_VERSION);
      return;
    }

    if (safeBrowserStorage.getItem(CLEANUP_STORAGE_KEY) === CLEANUP_VERSION) return;

    void (async () => {
      let registrations: readonly ServiceWorkerRegistration[] = [];
      let cacheNames: string[] = [];
      try {
        registrations = await navigator.serviceWorker?.getRegistrations() ?? [];
      } catch {
        // A browser may disable service workers in private/standalone mode.
      }
      try {
        cacheNames = await window.caches?.keys() ?? [];
      } catch {
        // Cache Storage is not required to use the app.
      }

      if (registrations.length === 0 && cacheNames.length === 0) {
        safeBrowserStorage.setItem(CLEANUP_STORAGE_KEY, CLEANUP_VERSION);
        return;
      }

      await Promise.allSettled(registrations.map((registration) => registration.unregister()));
      await Promise.allSettled(cacheNames.map((name) => window.caches.delete(name)));
      safeBrowserStorage.setItem(CLEANUP_STORAGE_KEY, CLEANUP_VERSION);

      const refreshUrl = new URL(window.location.href);
      refreshUrl.searchParams.set(CLEANUP_QUERY_KEY, CLEANUP_VERSION);
      window.location.replace(refreshUrl.toString());
    })();
  }, []);

  return null;
}
