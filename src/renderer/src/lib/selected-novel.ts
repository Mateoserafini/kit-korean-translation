const KEY = 'kit.selectedNovel';

/** Minimal slice of Storage so the logic stays testable without a DOM. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadSelectedNovel(store: KeyValueStore): string | null {
  try {
    const value = store.getItem(KEY);
    return value && value.trim() !== '' ? value : null;
  } catch {
    return null;
  }
}

export function saveSelectedNovel(store: KeyValueStore, path: string | null): void {
  try {
    if (path === null) store.removeItem(KEY);
    else store.setItem(KEY, path);
  } catch {
    // Persisting the selection is best effort; the app keeps working without it.
  }
}
