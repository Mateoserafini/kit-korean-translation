import { app, BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import {
  BatchCloseInput,
  CandidateEdits,
  EntityStatus,
  removeNameOverride,
  renameEntity,
  setEntityStatus,
  setNameOverride,
} from '@core/index';
import { createGeminiClient } from '../gemini/client';
import { createElectronSecrets } from '../gemini/electronSecrets';
import { findNovel } from '../storage/novels';
import { createResetLock, type ResetLock } from '../translation/reset';
import { createReviewEngine, type ReviewEngine } from './engine';
import type { ReviewUpdate } from './types';

/** The renderer may only address folders the user opened: novelDir must be a remembered novel. */
export async function knownNovel(input: unknown): Promise<string> {
  const novelDir = z.string().min(1).parse(input);
  const known = await findNovel(app.getPath('userData'), novelDir);
  if (known === null) throw new Error(`Unknown novel folder: ${novelDir}`);
  return known;
}

const none = z.undefined();
const candidateId = z.string().min(1);

/** Review loop and Gemini key IPC. The API key only travels renderer -> main, never back. */
export function registerEngineIpc(): {
  /** Shared by engine and runner: held while a reset moves a novel's folders. */
  resetLock: ResetLock;
  engineFor: (novelDir: string) => ReviewEngine;
  /** The cached engine of a novel, without creating one. */
  peekEngine: (novelDir: string) => ReviewEngine | undefined;
  /** Forgets the cached engine; the next `engineFor` builds a fresh one that reads from disk. */
  dropEngine: (novelDir: string) => void;
  generate: ReturnType<typeof createGeminiClient>['generate'];
} {
  const keyStore = createElectronSecrets();
  const client = createGeminiClient({ loadApiKey: () => keyStore.loadApiKey() });
  const engines = new Map<string, ReviewEngine>();
  const resetLock = createResetLock();

  const engineFor = (novelDir: string): ReviewEngine => {
    resetLock.assertFree(novelDir);
    let engine = engines.get(novelDir);
    if (!engine) {
      engine = createReviewEngine({
        novelDir,
        generate: (req) => client.generate(req),
        onUpdate: (status) => {
          const update: ReviewUpdate = { novelDir, status };
          for (const w of BrowserWindow.getAllWindows()) {
            w.webContents.send('review:updated', update);
          }
        },
      });
      engines.set(novelDir, engine);
    }
    return engine;
  };

  function handle<S extends z.ZodType>(
    channel: string,
    schema: S,
    fn: (engine: ReviewEngine, payload: z.output<S>) => Promise<unknown>,
  ): void {
    ipcMain.handle(channel, async (_event, novelDir: unknown, payload: unknown) =>
      fn(engineFor(await knownNovel(novelDir)), schema.parse(payload)),
    );
  }

  handle('review:status', none, (e) => e.status());
  handle('review:start', none, (e) => e.start());
  handle('review:pause', none, (e) => e.pause());
  handle('review:approve', z.object({ candidateId, edits: CandidateEdits.optional() }), (e, p) =>
    e.approve(p.candidateId, p.edits),
  );
  handle('review:merge', z.object({ candidateId, intoEntityId: z.string().min(1) }), (e, p) =>
    e.merge(p.candidateId, p.intoEntityId),
  );
  handle('review:discard', z.object({ candidateId }), (e, p) => e.discard(p.candidateId));
  handle('review:next', none, (e) => e.next());
  handle('review:retry', none, (e) => e.retry());
  handle('review:summaryDraft', none, (e) => e.summaryDraft());
  handle('review:closeBatch', BatchCloseInput, (e, input) => e.closeBatch(input));

  // Entity edits from the renderer go through the engine queue so they never race the loop's own writes.
  const entityId = z.string().min(1);
  const nameEs = z.string().trim().min(1);
  const fromBatch = z.number().int().positive();
  handle('entities:rename', z.object({ id: entityId, nameEs }), (e, p) =>
    e.editEntities((r) => renameEntity(r, p.id, p.nameEs)),
  );
  handle('entities:setOverride', z.object({ id: entityId, fromBatch, nameEs }), (e, p) =>
    e.editEntities((r) => setNameOverride(r, p.id, p.fromBatch, p.nameEs)),
  );
  handle('entities:removeOverride', z.object({ id: entityId, fromBatch }), (e, p) =>
    e.editEntities((r) => removeNameOverride(r, p.id, p.fromBatch)),
  );
  handle('entities:setStatus', z.object({ id: entityId, status: EntityStatus }), (e, p) =>
    e.editEntities((r) => setEntityStatus(r, p.id, p.status)),
  );
  handle('entities:merge', z.object({ keepId: entityId, dropId: entityId }), (e, p) =>
    e.mergeEntity(p.keepId, p.dropId),
  );

  ipcMain.handle('gemini:hasKey', () => keyStore.hasApiKey());
  ipcMain.handle('gemini:saveKey', (_event, key: unknown) =>
    keyStore.saveApiKey(z.string().min(1).parse(key)),
  );
  ipcMain.handle('gemini:listModels', () => client.listModels());
  ipcMain.handle('gemini:clearKey', () => keyStore.clearApiKey());

  return {
    resetLock,
    engineFor,
    peekEngine: (novelDir) => engines.get(novelDir),
    dropEngine: (novelDir) => void engines.delete(novelDir),
    generate: (req) => client.generate(req),
  };
}
