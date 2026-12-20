import { resetProject, type ResetResult } from '../storage';

export const BUSY_MESSAGE = 'Pausá o esperá a que termine la llamada en curso';
export const RESET_LOCKED_MESSAGE = 'Reiniciando la novela, probá de nuevo en un momento';

export interface ResetLock {
  /** Throws while a reset of the novel is in progress. */
  assertFree(novelDir: string): void;
  /** Runs `fn` holding the novel's lock; refuses (and does not run) if it is already held. Released in `finally`. */
  run<T>(novelDir: string, fn: () => Promise<T>): Promise<T>;
}

/** Per-novel lock: while a reset moves the folders, no engine or runner of that novel may be created or used. */
export function createResetLock(): ResetLock {
  const held = new Set<string>();
  const assertFree = (novelDir: string): void => {
    if (held.has(novelDir)) throw new Error(RESET_LOCKED_MESSAGE);
  };
  return {
    assertFree,
    async run(novelDir, fn) {
      assertFree(novelDir);
      held.add(novelDir);
      try {
        return await fn();
      } finally {
        held.delete(novelDir);
      }
    },
  };
}

/**
 * Resets a novel: refuses while an extraction or translation call is in flight, drops the cached engine and
 * runner (the next IPC call builds fresh ones that read from disk), then moves the data to a backup.
 */
export async function resetNovel(
  novelDir: string,
  cached: {
    engine?: { isBusy(): boolean };
    runner?: { isBusy(): boolean };
    drop: () => void;
  },
  now?: Date,
  rename?: (from: string, to: string) => Promise<void>,
): Promise<ResetResult> {
  if (cached.engine?.isBusy() || cached.runner?.isBusy()) throw new Error(BUSY_MESSAGE);
  cached.drop();
  return resetProject(novelDir, { ...(now ? { now } : {}), ...(rename ? { rename } : {}) });
}
