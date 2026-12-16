import { useSyncExternalStore } from 'react';

/** A viewer's choice, the same in every view at once and remembered in localStorage (which may be unavailable). */
export interface StoredSetting<T> {
  get: () => T;
  set: (value: T) => void;
  /** Calls `listener` when the choice changes; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
}

/** `read` turns the saved text (null when nothing is saved or storage is unavailable) into the value, its default included. */
export function storedSetting<T>(key: string, read: (saved: string | null) => T, write: (value: T) => string = String): StoredSetting<T> {
  const listeners = new Set<() => void>();
  let value = (() => {
    try { return read(localStorage.getItem(key)); } catch { return read(null); }
  })();
  return {
    get: () => value,
    set: next => {
      if (Object.is(next, value)) return;
      value = next;
      try { localStorage.setItem(key, write(next)); } catch { /* Storage may be disabled. */ }
      listeners.forEach(listener => listener());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** The setting's current value; the component renders again when it changes. */
export function useStoredSetting<T>(setting: StoredSetting<T>): T {
  return useSyncExternalStore(setting.subscribe, setting.get);
}
