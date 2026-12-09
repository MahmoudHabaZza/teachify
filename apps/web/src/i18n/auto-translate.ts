"use client";

import api from "@/services/api/axios";

/**
 * Runtime auto-translation for tenant content.
 *
 * UI copy ships with the app in `ui-dictionary.json`, but everything a teacher
 * types (courses, blog posts, services, settings...) only exists in Arabic.
 * This module batches those strings to `/public/translate`, which caches the
 * result forever, and keeps a browser cache so repeat visits are instant.
 */

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
// Drop any older LibreTranslate output and refresh it with the new provider.
const STORAGE_KEY = "teachify:auto-translations:v2";
const MAX_STORED_ENTRIES = 8000;
const MAX_STORAGE_BYTES = 2_500_000;
const MAX_BATCH = 80;
const MAX_BATCH_CHARS = 55_000;
const FLUSH_DELAY_MS = 120;
const RETRY_AFTER_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 45_000;

type Listener = () => void;

const cache = new Map<string, string>();
const pending = new Set<string>();
const inFlight = new Set<string>();
const failedAt = new Map<string, number>();
const listeners = new Set<Listener>();

let loaded = false;
let flushing = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function hasArabic(value: string): boolean {
  return ARABIC.test(value);
}

function normalize(value: string): string {
  return value.trim();
}

function load(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [source, translated] of Object.entries(parsed)) {
      if (typeof translated === "string" && translated.trim()) {
        cache.set(source, translated);
      }
    }
  } catch {
    // A corrupt cache is not fatal; start fresh.
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access failures (private mode, quota...).
    }
  }
}

function persist(): void {
  if (typeof window === "undefined") return;

  try {
    const entries = Array.from(cache.entries());
    let start = 0;
    let payload = JSON.stringify(Object.fromEntries(entries));

    while (
      (payload.length > MAX_STORAGE_BYTES || entries.length - start > MAX_STORED_ENTRIES) &&
      entries.length - start > 100
    ) {
      start += Math.ceil(entries.length * 0.15);
      payload = JSON.stringify(Object.fromEntries(entries.slice(start)));
    }

    window.localStorage.setItem(STORAGE_KEY, payload);
  } catch {
    // Quota exceeded or storage disabled: the in-memory cache still works for
    // this session.
  }
}

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Listeners must never break the translation queue.
    }
  }
}

function scheduleFlush(): void {
  if (typeof window === "undefined" || timer !== null) return;
  timer = setTimeout(flush, FLUSH_DELAY_MS);
}

/** Flush already queued page copy as soon as the visitor shows intent to switch. */
export function flushAutoTranslationsNow(): void {
  if (typeof window === "undefined" || pending.size === 0) return;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  void flush();
}

async function flush(): Promise<void> {
  timer = null;
  if (flushing) {
    scheduleFlush();
    return;
  }

  const batch: string[] = [];
  let characters = 0;

  for (const text of pending) {
    const length = text.length;
    if (
      batch.length >= MAX_BATCH ||
      (batch.length > 0 && characters + length > MAX_BATCH_CHARS)
    ) {
      break;
    }
    batch.push(text);
    characters += length;
  }

  if (batch.length === 0) return;

  for (const text of batch) {
    pending.delete(text);
    inFlight.add(text);
  }

  flushing = true;

  try {
    const { data } = await api.post<{ translations?: Record<string, string> }>(
      "/public/translate",
      { texts: batch, source: "ar", target: "en" },
      { timeout: REQUEST_TIMEOUT_MS },
    );

    const translations = data?.translations ?? {};
    let changed = false;

    for (const text of batch) {
      const translated = translations[text];
      if (typeof translated === "string" && translated.trim()) {
        const value = translated.trim();
        if (cache.get(text) !== value) {
          cache.set(text, value);
          changed = true;
        }
        failedAt.delete(text);
      } else {
        failedAt.set(text, Date.now());
      }
    }

    if (changed) {
      persist();
      notify();
    }
  } catch {
    const now = Date.now();
    for (const text of batch) failedAt.set(text, now);
  } finally {
    for (const text of batch) inFlight.delete(text);
    flushing = false;
    if (pending.size > 0) scheduleFlush();
  }
}

/** Cached translation for a string, if one has been fetched already. */
export function getAutoTranslation(value: string): string | undefined {
  load();
  return cache.get(normalize(value));
}

/**
 * Queue strings for translation. Unknown strings are deduplicated and sent in
 * batches; the registered listeners are notified when results arrive.
 */
export function queueAutoTranslation(values: Iterable<string>): void {
  if (typeof window === "undefined") return;
  load();

  let added = false;
  const now = Date.now();

  for (const value of values) {
    const text = normalize(value);
    if (!text || !hasArabic(text)) continue;
    if (cache.has(text) || pending.has(text) || inFlight.has(text)) continue;

    const failed = failedAt.get(text);
    if (failed !== undefined && now - failed < RETRY_AFTER_MS) continue;

    pending.add(text);
    added = true;
  }

  if (added) scheduleFlush();
}

export function subscribeAutoTranslation(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
