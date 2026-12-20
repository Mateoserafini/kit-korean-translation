import { BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { TranslationConfig } from '@core/index';
import type { ReviewEngine } from '../engine/engine';
import { knownNovel } from '../engine/ipc';
import type { TranslationUpdate } from '../engine/types';
import type { GenerateRequest } from '../gemini/client';
import { resetNovel, type ResetLock } from './reset';
import type { ReviewUpdate } from '../engine/types';
import { createTranslationRunner, type TranslationRunner } from './runner';
import type { GeminiResult } from '@core/index';

export interface TranslationIpcDeps {
  resetLock: ResetLock;
  engineFor: (novelDir: string) => ReviewEngine;
  peekEngine: (novelDir: string) => ReviewEngine | undefined;
  dropEngine: (novelDir: string) => void;
  generate: <T>(req: GenerateRequest<T>) => Promise<GeminiResult<T>>;
}

const none = z.undefined();

/** Translation IPC. Run logs go through the novel's review engine queue; the renderer may only use known novels. */
export function registerTranslationIpc({
  resetLock,
  engineFor,
  peekEngine,
  dropEngine,
  generate,
}: TranslationIpcDeps): void {
  const runners = new Map<string, TranslationRunner>();

  const runnerFor = (novelDir: string): TranslationRunner => {
    resetLock.assertFree(novelDir);
    let runner = runners.get(novelDir);
    if (!runner) {
      runner = createTranslationRunner({
        novelDir,
        generate,
        recordRun: (result, info) => engineFor(novelDir).recordRun(result, info),
        onUpdate: (status) => {
          const update: TranslationUpdate = { novelDir, status };
          for (const w of BrowserWindow.getAllWindows()) {
            w.webContents.send('translation:updated', update);
          }
        },
      });
      runners.set(novelDir, runner);
    }
    return runner;
  };

  function handle<S extends z.ZodType>(
    channel: string,
    schema: S,
    fn: (runner: TranslationRunner, payload: z.output<S>) => Promise<unknown>,
  ): void {
    ipcMain.handle(channel, async (_event, novelDir: unknown, payload: unknown) =>
      fn(runnerFor(await knownNovel(novelDir)), schema.parse(payload)),
    );
  }

  // Starting over: lives here because it needs both per-novel caches (engine and runner).
  ipcMain.handle('project:reset', async (_event, input: unknown) => {
    const novelDir = await knownNovel(input);
    const result = await resetLock.run(novelDir, () =>
      resetNovel(novelDir, {
        engine: peekEngine(novelDir),
        runner: runners.get(novelDir),
        drop: () => {
          dropEngine(novelDir);
          runners.delete(novelDir);
        },
      }),
    );
    // open screens refresh from the fresh instances; the reset already succeeded, so a failed
    // refresh must not report it as failed (the screens reload on their next call anyway)
    try {
      const [review, translation] = await Promise.all([
        engineFor(novelDir).status(),
        runnerFor(novelDir).status(),
      ]);
      const reviewUpdate: ReviewUpdate = { novelDir, status: review };
      const translationUpdate: TranslationUpdate = { novelDir, status: translation };
      for (const w of BrowserWindow.getAllWindows()) {
        w.webContents.send('review:updated', reviewUpdate);
        w.webContents.send('translation:updated', translationUpdate);
      }
    } catch {
      // ignored on purpose: see above
    }
    return result;
  });

  const chapter = z.number().int().nonnegative();
  handle('translation:status', none, (r) => r.status());
  handle('translation:start', z.object({ chapters: z.array(chapter).max(10_000) }), (r, p) =>
    r.start(p.chapters),
  );
  handle('translation:pause', none, (r) => r.pause());
  handle('translation:resume', none, (r) => r.resume());
  handle('translation:cancel', none, (r) => r.cancel());
  handle('translation:read', z.object({ chapter }), (r, p) => r.readTranslation(p.chapter));
  handle('translation:setConfig', TranslationConfig.partial().strict(), (r, p) => r.setConfig(p));
}
