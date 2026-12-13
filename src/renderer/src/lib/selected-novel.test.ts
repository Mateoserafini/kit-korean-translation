import { describe, expect, it } from 'vitest';
import { loadSelectedNovel, saveSelectedNovel, type KeyValueStore } from './selected-novel';

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('selected novel persistence', () => {
  it('round-trips a path and clears it', () => {
    const store = memoryStore();
    expect(loadSelectedNovel(store)).toBeNull();
    saveSelectedNovel(store, 'C:/novelas/a');
    expect(loadSelectedNovel(store)).toBe('C:/novelas/a');
    saveSelectedNovel(store, null);
    expect(loadSelectedNovel(store)).toBeNull();
  });

  it('treats blank values and storage failures as no selection', () => {
    const store = memoryStore();
    store.setItem('kit.selectedNovel', '  ');
    expect(loadSelectedNovel(store)).toBeNull();
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadSelectedNovel(broken)).toBeNull();
    expect(() => saveSelectedNovel(broken, 'x')).not.toThrow();
  });
});
