import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { NovelEntry } from '@renderer/lib/types';
import { errorMessage } from '@renderer/lib/errors';
import { loadSelectedNovel, saveSelectedNovel } from '@renderer/lib/selected-novel';

export interface CurrentNovel {
  path: string;
  title: string;
}

export type ChapterCount =
  { status: 'loading' } | { status: 'ready'; count: number } | { status: 'error'; message: string };

interface NovelContextValue {
  novel: CurrentNovel | null;
  chapters: ChapterCount | null;
  /** Re-opens the project and recounts the chapters (after the folder changed under the app). */
  reload(): void;
  select(entry: NovelEntry): void;
  clear(): void;
}

const NovelContext = createContext<NovelContextValue | null>(null);

function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** Holds the selected novel (persisted in localStorage) and its chapter count. */
export function NovelProvider({ children }: { children: ReactNode }) {
  const [novel, setNovel] = useState<CurrentNovel | null>(() => {
    const path = loadSelectedNovel(localStorage);
    return path ? { path, title: baseName(path) } : null;
  });
  const [result, setResult] = useState<{ path: string; state: ChapterCount } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const path = novel?.path ?? null;

  // Opening the project validates the folder and creates `.nexus/` when missing.
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    window.api.project
      .open(path)
      .then(() => window.api.project.listChapters(path))
      .then((plan) => {
        if (!cancelled)
          setResult({ path, state: { status: 'ready', count: plan.chapters.length } });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setResult({ path, state: { status: 'error', message: errorMessage(error) } });
      });
    return () => {
      cancelled = true;
    };
  }, [path, reloadKey]);

  // A remembered novel that is no longer in the list is dropped; otherwise its real title is used.
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    window.api.novels
      .list()
      .then((entries) => {
        if (cancelled) return;
        const entry = entries.find((e) => e.path === path);
        if (!entry) {
          saveSelectedNovel(localStorage, null);
          setNovel(null);
        } else {
          setNovel((current) => (current?.path === path ? { path, title: entry.title } : current));
        }
      })
      .catch(() => {
        // The list screen reports this error; the selection stays as remembered.
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const select = useCallback((entry: NovelEntry) => {
    saveSelectedNovel(localStorage, entry.path);
    setNovel({ path: entry.path, title: entry.title });
  }, []);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const clear = useCallback(() => {
    saveSelectedNovel(localStorage, null);
    setNovel(null);
  }, []);

  const value = useMemo(() => {
    const chapters: ChapterCount | null = !novel
      ? null
      : result?.path === novel.path
        ? result.state
        : { status: 'loading' };
    return { novel, chapters, reload, select, clear };
  }, [novel, result, reload, select, clear]);
  return <NovelContext.Provider value={value}>{children}</NovelContext.Provider>;
}

export function useNovel(): NovelContextValue {
  const value = useContext(NovelContext);
  if (!value) throw new Error('useNovel must be used inside NovelProvider');
  return value;
}
