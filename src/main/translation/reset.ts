import { resetProject, type ResetResult } from '../storage';

export const BUSY_MESSAGE = 'Pausá o esperá a que termine la llamada en curso';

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
): Promise<ResetResult> {
  if (cached.engine?.isBusy() || cached.runner?.isBusy()) throw new Error(BUSY_MESSAGE);
  cached.drop();
  return resetProject(novelDir, now ? { now } : {});
}
