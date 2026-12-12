import type { StateStorage } from "zustand/middleware";

const memoryStorage = new Map<string, string>();

/** Keep client state usable when a browser blocks or exhausts localStorage. */
export const safeBrowserStorage: StateStorage = {
  getItem(name) {
    try {
      const value = window.localStorage.getItem(name);
      if (value !== null) memoryStorage.set(name, value);
      return value ?? memoryStorage.get(name) ?? null;
    } catch {
      return memoryStorage.get(name) ?? null;
    }
  },
  setItem(name, value) {
    memoryStorage.set(name, value);
    try {
      window.localStorage.setItem(name, value);
    } catch {
      // The in-memory copy still supports navigation in this browser session.
    }
  },
  removeItem(name) {
    memoryStorage.delete(name);
    try {
      window.localStorage.removeItem(name);
    } catch {
      // Clearing an unavailable store is already satisfied in memory.
    }
  },
};
