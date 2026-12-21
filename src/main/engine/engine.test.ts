import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entity, ExtractionResult, Quote } from '@core/index';
import { costUsd } from '@core/index';
import type { GenerateRequest } from '../gemini/client';
import {
  initProject,
  listRuns,
  readBatch,
  readEntities,
  readReviewState,
  resetProject,
  writeBatch,
  writeEntities,
  writeProjectConfig,
} from '../storage';
import { createReviewEngine, type ReviewEngine } from './engine';
import type { ReviewStatus } from './types';

type Result = ExtractionResult | { summary: string };
type Handler = (req: GenerateRequest<unknown>, chapters: number[]) => Result | Promise<Result>;

const q = (chapter: number, text: string): Quote => ({ chapter, text });
const empty: ExtractionResult = { newEntities: [], newVariants: [], updatedRoles: [] };
const newEntity = (hangul: string, nameEs: string, chapter: number, extra = {}) => ({
  hangul,
  nameEs,
  type: 'character' as const,
  role: 'rol',
  description: 'desc',
  quotes: [q(chapter, `${hangul} 인용`)],
  ...extra,
});
const extraction = (...newEntities: ReturnType<typeof newEntity>[]): ExtractionResult => ({
  ...empty,
  newEntities,
});

const sirone: Entity = {
  id: 'ent-1',
  type: 'character',
  hangul: '시로네',
  hangulVariants: [],
  nameEs: 'Shirone',
  nameOverrides: [],
  firstSeenChapter: 1,
  chaptersSeen: [1],
  status: 'approved',
};
const locked: Entity = {
  ...sirone,
  id: 'ent-2',
  hangul: '윈드 커터',
  nameEs: 'Wind Cutter',
  type: 'skill',
  status: 'locked',
  chaptersSeen: [],
};

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

let dir: string;
let calls: { chapters: number[]; summary: boolean }[];
let handler: Handler;
let updates: ReviewStatus[];

/** 12 chapters, chunks of 2, batches of 6 (3 chunks): batch 1 = chapters 1-6, batch 2 = 7-12. */
async function setup(): Promise<ReviewEngine> {
  await initProject(dir);
  await writeProjectConfig(dir, { model: 'test-model', chunkSize: 2, batchSize: 6 });
  for (let n = 1; n <= 12; n++) {
    await writeFile(join(dir, `Chapter - ${n} - t.txt`), `시로네 장면 ${n}`, 'utf8');
  }
  await writeEntities(dir, { version: 1, entities: [sirone, locked] });
  return engineFor();
}

const created: ReviewEngine[] = [];
function track(engine: ReviewEngine): ReviewEngine {
  created.push(engine);
  return engine;
}

function engineFor(): ReviewEngine {
  return track(
    createReviewEngine({
      novelDir: dir,
      now: () => Date.now(),
      onUpdate: (s) => updates.push(s),
      generate: async <T>(req: GenerateRequest<T>) => {
        const chapters = [...req.prompt.matchAll(/\[Capítulo (\d+)\]/g)].map((m) => Number(m[1]));
        calls.push({ chapters, summary: chapters.length === 0 });
        const data = await handler(req as GenerateRequest<unknown>, chapters);
        return {
          ok: true as const,
          data: data as T,
          usage: { inputTokens: 1000, outputTokens: 200 },
          finishReason: 'STOP',
          durationMs: 5,
        };
      },
    }),
  );
}

const chunkCalls = (first: number) => calls.filter((c) => c.chapters[0] === first).length;
const state = async (e: ReviewEngine) => (await e.status()).state!;
const text = (name: string) => readFile(join(dir, '.nexus', name), 'utf8');
async function snapshotFiles(): Promise<string> {
  const parts = [await text('entities.json'), await text('review-state.json')];
  for (const f of await readdir(join(dir, '.nexus', 'batches')))
    parts.push(await text(`batches/${f}`));
  parts.push((await readdir(join(dir, '.nexus', 'runs'))).join(','));
  return parts.join('\n--\n');
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'engine-'));
  calls = [];
  updates = [];
  handler = () => empty;
});
afterEach(async () => {
  // background pre-extractions may still be writing; wait before removing the temp dir
  await Promise.all(created.splice(0).map((e) => e.whenIdle()));
  await rm(dir, { recursive: true, force: true });
});

describe('review loop flow', () => {
  beforeEach(() => {
    handler = (_r, ch) =>
      ch[0] === 1
        ? extraction(
            newEntity('아르핀', 'Arpin', 1),
            newEntity('가온', 'Gaon', 2),
            newEntity('리온', 'Lion', 2),
            newEntity('시로네', 'Shirone', 2),
          )
        : empty;
  });

  it('extracts, approves (with edits), merges, discards and persists after every action', async () => {
    const e = await setup();
    await e.start();
    await e.whenIdle();
    let s = await state(e);
    expect(s).toMatchObject({ batchId: 1, chunkId: 1, phase: 'reviewing', reviewedCount: 0 });
    expect(s.candidates.map((c) => [c.hangul, c.classification])).toEqual([
      ['아르핀', 'new'],
      ['가온', 'new'],
      ['리온', 'new'],
      ['시로네', 'match'],
    ]);
    // local scan filled chaptersSeen (chunk 1 and the pre-extracted chunk 2)
    expect((await readEntities(dir)).entities[0]!.chaptersSeen).toEqual([1, 2, 3, 4]);

    const id = (h: string) => s.candidates.find((c) => c.hangul === h)!.id;
    const reload = async () => expect(await readReviewState(dir)).toEqual(await state(e));

    await e.approve(id('아르핀'), { nameEs: 'Arpín', role: 'Amiga' });
    await reload();
    let reg = await readEntities(dir);
    expect(reg.entities.find((x) => x.hangul === '아르핀')).toMatchObject({
      id: 'ent-3',
      nameEs: 'Arpín',
      status: 'approved',
    });
    let batch = await readBatch(dir, 1);
    expect(batch).toMatchObject({
      status: 'open',
      fromChapter: 1,
      toChapter: 6,
      newEntityIds: ['ent-3'],
    });
    expect(batch!.entries).toEqual([
      { entityId: 'ent-3', role: 'Amiga', description: 'desc', state: '' },
    ]);

    s = await state(e);
    await e.merge(id('가온'), 'ent-1');
    await reload();
    reg = await readEntities(dir);
    expect(reg.entities[0]!.hangulVariants).toEqual(['가온']);

    s = await state(e);
    await e.discard(id('리온'));
    await reload();
    expect((await readEntities(dir)).entities).toHaveLength(3);

    s = await state(e);
    await e.approve(id('시로네'));
    await reload();
    batch = await readBatch(dir, 1);
    expect(batch!.newEntityIds).toEqual(['ent-3']);
    expect(batch!.entries.map((x) => x.entityId)).toEqual(['ent-3', 'ent-1']);

    s = await state(e);
    expect(s.candidates).toEqual([]);
    expect(s.reviewedCount).toBe(4);
    await e.next();
    await reload();
    expect(await state(e)).toMatchObject({ chunkId: 2, phase: 'reviewing', reviewedCount: 0 });
    expect(updates.length).toBeGreaterThan(0);
  });

  it('rejects bad actions and leaves stored data unchanged', async () => {
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const s = await state(e);
    const before = await snapshotFiles();
    await expect(e.approve('nope')).rejects.toThrow(/Unknown candidate/);
    await expect(e.merge('nope', 'ent-1')).rejects.toThrow(/Unknown candidate/);
    await expect(e.merge(s.candidates[0]!.id, 'ent-99')).rejects.toThrow(/Unknown entity/);
    await expect(e.discard('nope')).rejects.toThrow(/Unknown candidate/);
    await expect(e.approve(s.candidates[0]!.id, { nameEs: '' })).rejects.toThrow();
    await expect(e.approve(s.candidates[0]!.id, { bogus: 1 } as never)).rejects.toThrow();
    await expect(e.next()).rejects.toThrow(/pending/i);
    expect(await snapshotFiles()).toBe(before);
    expect(await state(e)).toEqual(s);
  });

  it('re-approving after a crash between registry write and state write does not duplicate the entity', async () => {
    handler = (_r, ch) => (ch[0] === 1 ? extraction(newEntity('아르핀', 'Arpin', 1)) : empty);
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const c = (await state(e)).candidates[0]!;
    const { approveCandidate } = await import('@core/index');
    await writeEntities(dir, approveCandidate(await readEntities(dir), c).registry); // crash after registry write
    const e2 = engineFor();
    await e2.start();
    await e2.whenIdle();
    await e2.approve((await state(e2)).candidates[0]!.id);
    expect((await readEntities(dir)).entities.filter((x) => x.hangul === '아르핀')).toHaveLength(1);
  });

  it('never lets an approved candidate touch a locked entity', async () => {
    handler = (_r, ch) =>
      ch[0] === 1 ? extraction(newEntity('윈드 커터', 'Otro Nombre', 2, { type: 'term' })) : empty;
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const c = (await state(e)).candidates[0]!;
    expect(c).toMatchObject({ classification: 'match', matchedEntityId: 'ent-2' });
    await e.approve(c.id, { nameEs: 'Hack', type: 'term' });
    const after = (await readEntities(dir)).entities.find((x) => x.id === 'ent-2')!;
    expect(after).toMatchObject({
      nameEs: 'Wind Cutter',
      type: 'skill',
      hangulVariants: [],
      status: 'locked',
      chaptersSeen: [2],
    });
  });
});

describe('errors and retry', () => {
  it('logs the run, enters phase error on a failed call, and retry recovers', async () => {
    await setup();
    let fail = true;
    const failing = track(
      createReviewEngine({
        novelDir: dir,
        generate: async <T>() => {
          calls.push({ chapters: [], summary: false });
          return fail
            ? {
                ok: false as const,
                error: 'finishReason MAX_TOKENS',
                finishReason: 'MAX_TOKENS',
                usage: { inputTokens: 500, outputTokens: 900 },
                durationMs: 7,
              }
            : {
                ok: true as const,
                data: extraction(newEntity('아르핀', 'Arpin', 1)) as T,
                usage: { inputTokens: 1000, outputTokens: 200 },
                finishReason: 'STOP',
                durationMs: 5,
              };
        },
      }),
    );
    await failing.start();
    await failing.whenIdle();
    const s = await state(failing);
    expect(s).toMatchObject({
      phase: 'error',
      error: 'finishReason MAX_TOKENS',
      candidates: [],
      batchId: 1,
      chunkId: 1,
    });
    expect(await readReviewState(dir)).toEqual(s);
    const runs = await listRuns(dir);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      finishReason: 'MAX_TOKENS',
      error: 'finishReason MAX_TOKENS',
      inputTokens: 500,
      outputTokens: 900,
      model: 'test-model',
      chunk: { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 2 },
    });

    fail = false;
    await failing.retry();
    await failing.whenIdle();
    const ok = await state(failing);
    expect(ok.phase).toBe('reviewing');
    expect(ok.error).toBeUndefined();
    expect(ok.candidates).toHaveLength(1);
    // failed call, retry, and the pre-extraction that follows the retry
    expect(await listRuns(dir)).toHaveLength(3);
    await expect(failing.retry()).rejects.toThrow();
  });
});

describe('pre-extraction', () => {
  beforeEach(() => {
    handler = (_r, ch) =>
      extraction(newEntity(ch[0] === 1 ? '아르핀' : '아르핀', 'Arpin', ch[0] ?? 1));
  });

  it('extracts exactly one chunk ahead, promotes it on next, and never calls twice per chunk', async () => {
    const e = await setup();
    await e.start();
    await e.whenIdle();
    expect(calls.map((c) => c.chapters[0])).toEqual([1, 3]);
    let s = await state(e);
    expect(s.preExtracted).toMatchObject({ batchId: 1, chunkId: 2 });
    expect((await e.status()).preExtracting).toBe(false);

    await e.approve(s.candidates[0]!.id);
    await e.next();
    await e.whenIdle();
    s = await state(e);
    expect(s).toMatchObject({ chunkId: 2, phase: 'reviewing', preExtracted: { chunkId: 3 } });
    // promoted from pre-extraction: no second call for chunk 2, and chunk 3 was pre-extracted once
    expect(calls.map((c) => c.chapters[0])).toEqual([1, 3, 5]);
    // 아르핀 was approved in chunk 1: the promoted candidate is reclassified as a match
    expect(s.candidates[0]).toMatchObject({ classification: 'match', matchedEntityId: 'ent-3' });
  });

  it('does not start a second call when next() arrives while the pre-extraction is in flight', async () => {
    const gate = deferred();
    handler = async (_r, ch) => {
      if (ch[0] === 3) await gate.promise;
      return extraction(newEntity(ch[0] === 1 ? '아르핀' : '리온', 'X', ch[0] ?? 1));
    };
    const e = await setup();
    await e.start();
    for (let i = 0; i < 50 && calls.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    expect(calls.map((c) => c.chapters[0])).toEqual([1, 3]);
    expect((await e.status()).preExtracting).toBe(true);
    await e.discard((await state(e)).candidates[0]!.id);
    await e.next();
    expect(await state(e)).toMatchObject({ chunkId: 2, phase: 'extracting' });
    gate.release();
    await e.whenIdle();
    expect(chunkCalls(3)).toBe(1);
    const s = await state(e);
    expect(s).toMatchObject({ chunkId: 2, phase: 'reviewing' });
    expect(s.candidates.map((c) => c.hangul)).toEqual(['리온']);
  });

  it('pause stops new calls but lets an in-flight one finish and be stored; resume continues', async () => {
    const gate = deferred();
    handler = async (_r, ch) => {
      if (ch[0] === 1) await gate.promise;
      return extraction(newEntity('아르핀', 'Arpin', ch[0] ?? 1));
    };
    const e = await setup();
    await e.start();
    await e.pause();
    gate.release();
    await e.whenIdle();
    expect((await state(e)).phase).toBe('reviewing');
    expect((await state(e)).candidates).toHaveLength(1);
    expect((await e.status()).paused).toBe(true);
    expect(calls).toHaveLength(1);
    expect((await state(e)).preExtracted).toBeNull();

    await e.start();
    await e.whenIdle();
    expect(calls.map((c) => c.chapters[0])).toEqual([1, 3]);
    expect((await e.status()).paused).toBe(false);
  });

  it('does not lose an approve or a pre-extraction result when they race', async () => {
    const gate = deferred();
    handler = async (_r, ch) => {
      if (ch[0] === 3) await gate.promise;
      return ch[0] === 1
        ? extraction(newEntity('아르핀', 'Arpin', 1), newEntity('가온', 'Gaon', 1))
        : extraction(newEntity('리온', 'Lion', 3));
    };
    const e = await setup();
    await e.start();
    for (let i = 0; i < 50 && calls.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    const [a, b] = (await state(e)).candidates;
    gate.release();
    await Promise.all([e.approve(a!.id), e.approve(b!.id)]);
    await e.whenIdle();
    const disk = (await readReviewState(dir))!;
    expect(disk.candidates).toEqual([]);
    expect(disk.reviewedCount).toBe(2);
    expect(disk.preExtracted?.candidates.map((c) => c.hangul)).toEqual(['리온']);
    expect((await readEntities(dir)).entities.map((x) => x.hangul)).toEqual([
      '시로네',
      '윈드 커터',
      '아르핀',
      '가온',
    ]);
    expect((await readBatch(dir, 1))!.entries).toHaveLength(2);
    expect(await listRuns(dir)).toHaveLength(2);
  });
});

describe('totals', () => {
  it('reports tokens and cost for the current chunk and in total', async () => {
    const e = await setup();
    // a model with a known price: costs are never estimated for unknown ones
    await writeProjectConfig(dir, { model: 'gemini-4-hydrogen', chunkSize: 2, batchSize: 6 });
    await e.start();
    await e.whenIdle();
    const one = {
      inputTokens: 1000,
      outputTokens: 200,
      costUsd: costUsd({ inputTokens: 1000, outputTokens: 200 }),
      unpricedRuns: 0,
    };
    let s = await e.status();
    expect(s.totals.chunk).toEqual(one);
    expect(s.totals.total).toEqual({
      inputTokens: 2000,
      outputTokens: 400,
      costUsd: one.costUsd * 2,
      unpricedRuns: 0,
    });
    expect(s).toMatchObject({
      chunk: { fromChapter: 1, toChapter: 2 },
      batchCount: 2,
      chunksInBatch: 3,
      pendingCount: 0,
    });
    await e.next();
    await e.whenIdle();
    s = await e.status();
    expect(s.totals.chunk).toEqual(one);
    expect(s.totals.total.inputTokens).toBe(3000);
  });
});

describe('resume', () => {
  it('a new engine over the same folder continues from the saved state without new calls', async () => {
    handler = () => extraction(newEntity('아르핀', 'Arpin', 1));
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const saved = await state(e);
    calls = [];
    const again = engineFor();
    expect((await again.status()).state).toEqual(saved);
    await again.start();
    await again.whenIdle();
    expect(calls).toEqual([]);
    expect(await state(again)).toEqual(saved);
  });

  it('re-extracts a chunk whose extraction was interrupted', async () => {
    handler = () => extraction(newEntity('아르핀', 'Arpin', 1));
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const s = await state(e);
    await writeFile(
      join(dir, '.nexus', 'review-state.json'),
      JSON.stringify({ ...s, candidates: [], preExtracted: null, phase: 'extracting' }),
    );
    calls = [];
    const again = engineFor();
    await again.start();
    await again.whenIdle();
    expect((await state(again)).candidates).toHaveLength(1);
    expect(chunkCalls(1)).toBe(1);
  });
});

describe('automatic awaiting-close', () => {
  const toLastChunk = async (e: ReviewEngine) => {
    await e.start();
    await e.whenIdle();
    for (let i = 0; i < 2; i++) {
      await e.next();
      await e.whenIdle();
    }
  };

  it.each(['discard', 'approve', 'merge'] as const)(
    '%s of the last candidate of the last chunk goes to awaiting-close',
    async (action) => {
      handler = (_r, ch) => (ch[0] === 5 ? extraction(newEntity('아르핀', 'Arpin', 5)) : empty);
      const e = await setup();
      await toLastChunk(e);
      const s0 = await state(e);
      expect(s0).toMatchObject({ chunkId: 3, phase: 'reviewing' });
      const id = s0.candidates[0]!.id;
      if (action === 'discard') await e.discard(id);
      else if (action === 'approve') await e.approve(id);
      else await e.merge(id, 'ent-1');
      const s = await state(e);
      expect(s).toMatchObject({ chunkId: 3, phase: 'awaiting-close', preExtracted: null });
      expect(s.candidates).toEqual([]);
      expect(await readReviewState(dir)).toEqual(s);
    },
  );

  it('the last candidate of a non-last chunk stays reviewing until next()', async () => {
    handler = (_r, ch) => (ch[0] === 1 ? extraction(newEntity('아르핀', 'Arpin', 1)) : empty);
    const e = await setup();
    await e.start();
    await e.whenIdle();
    await e.discard((await state(e)).candidates[0]!.id);
    expect(await state(e)).toMatchObject({ chunkId: 1, phase: 'reviewing', candidates: [] });
    await e.next();
    expect(await state(e)).toMatchObject({ chunkId: 2 });
  });

  it('a zero-candidate extraction of the last chunk goes to awaiting-close', async () => {
    const e = await setup();
    await toLastChunk(e);
    expect(await state(e)).toMatchObject({
      chunkId: 3,
      phase: 'awaiting-close',
      preExtracted: null,
    });
    await expect(e.next()).rejects.toThrow(/awaiting-close/);
  });

  it('start() moves an already stored stuck state to awaiting-close and the batch can be closed', async () => {
    await setup();
    await writeFile(
      join(dir, '.nexus', 'review-state.json'),
      JSON.stringify({
        batchId: 1,
        chunkId: 3,
        candidates: [],
        preExtracted: null,
        phase: 'reviewing',
        reviewedCount: 39,
      }),
    );
    const again = engineFor();
    await again.start();
    await again.whenIdle();
    expect(await state(again)).toMatchObject({
      batchId: 1,
      chunkId: 3,
      phase: 'awaiting-close',
      reviewedCount: 39,
    });
    expect(await readReviewState(dir)).toMatchObject({ phase: 'awaiting-close' });
    expect(calls).toEqual([]);
    await again.closeBatch({ summary: 's', roles: [] });
    await again.whenIdle(); // closing launches the next batch's extraction in background
    expect(await readBatch(dir, 1)).toMatchObject({ status: 'closed' });
  });

  it('reclassify keeps the variants of a pre-extracted candidate', async () => {
    handler = (_r, ch) =>
      ch[0] === 3
        ? extraction(newEntity('아르핀', 'Arpin', 3, { hangulVariants: ['오젠트 아르핀'] }))
        : empty;
    const e = await setup();
    await e.start();
    await e.whenIdle();
    await e.next();
    expect((await state(e)).candidates[0]).toMatchObject({ hangulVariants: ['오젠트 아르핀'] });
  });
});

describe('close batch', () => {
  async function toAwaitingClose(): Promise<ReviewEngine> {
    handler = (_r, ch) =>
      ch.length === 0
        ? { summary: 'Resumen del lote.' }
        : ch[0] === 1
          ? extraction(newEntity('아르핀', 'Arpin', 1))
          : empty;
    const e = await setup();
    await e.start();
    await e.whenIdle();
    await e.approve((await state(e)).candidates[0]!.id);
    for (let i = 0; i < 2; i++) {
      await e.next();
      await e.whenIdle();
    }
    return e;
  }

  it('is awaiting-close after the last chunk of the batch', async () => {
    const e = await toAwaitingClose();
    expect(await state(e)).toMatchObject({ batchId: 1, chunkId: 3, phase: 'awaiting-close' });
    expect(await readReviewState(dir)).toEqual(await state(e));
    // nothing was pre-extracted across the batch boundary
    expect(calls.map((c) => c.chapters[0])).toEqual([1, 3, 5]);
  });

  it('drafts a summary with a small call and logs it', async () => {
    const e = await toAwaitingClose();
    const runsBefore = (await listRuns(dir)).length;
    const draft = await e.summaryDraft();
    expect(draft).toBe('Resumen del lote.');
    expect(calls.at(-1)!.summary).toBe(true);
    expect((await listRuns(dir)).length).toBe(runsBefore + 1);
    expect(await readBatch(dir, 1)).toMatchObject({ status: 'open', summary: '' });
  });

  it('returns the stored summary without a call when the batch was already closed by a crashed attempt', async () => {
    const e = await toAwaitingClose();
    const open = (await readBatch(dir, 1))!;
    await writeBatch(dir, { ...open, status: 'closed', summary: 'Ya cerrado.' }); // crash before the state write
    const callsBefore = calls.length;
    const runsBefore = (await listRuns(dir)).length;
    expect(await e.summaryDraft()).toBe('Ya cerrado.');
    expect(calls.length).toBe(callsBefore);
    expect((await listRuns(dir)).length).toBe(runsBefore);
    expect(await state(e)).toMatchObject({ batchId: 1, phase: 'awaiting-close' });
  });

  it('closes the batch with the user edits, freezes it and moves to the next batch', async () => {
    const e = await toAwaitingClose();
    handler = (_r, ch) => (ch[0] === 7 ? extraction(newEntity('리온', 'Lion', 7)) : empty);
    await e.closeBatch({
      summary: 'Resumen final.',
      roles: [{ entityId: 'ent-3', role: 'Aliada', description: 'Editada' }],
    });
    const frozen = await text('batches/batch_01.json');
    expect(await readBatch(dir, 1)).toMatchObject({
      status: 'closed',
      summary: 'Resumen final.',
      entries: [{ entityId: 'ent-3', role: 'Aliada', description: 'Editada' }],
      newEntityIds: ['ent-3'],
    });
    await e.whenIdle();
    expect(await state(e)).toMatchObject({ batchId: 2, chunkId: 1, phase: 'reviewing' });
    expect(chunkCalls(7)).toBe(1);

    await e.approve((await state(e)).candidates[0]!.id);
    expect(await text('batches/batch_01.json')).toBe(frozen);
    expect(await readBatch(dir, 2)).toMatchObject({
      status: 'open',
      fromChapter: 7,
      toChapter: 12,
      newEntityIds: ['ent-4'],
    });
  });

  it('rejects closing or drafting outside awaiting-close, changing nothing', async () => {
    const e = await setup();
    await e.start();
    await e.whenIdle();
    const before = await snapshotFiles();
    await expect(e.closeBatch({ summary: 's', roles: [] })).rejects.toThrow(/awaiting/i);
    await expect(e.summaryDraft()).rejects.toThrow(/awaiting/i);
    expect(await snapshotFiles()).toBe(before);
  });

  it('rejects an unknown entity in the roles, changing nothing', async () => {
    const e = await toAwaitingClose();
    const before = await snapshotFiles();
    await expect(
      e.closeBatch({ summary: 's', roles: [{ entityId: 'ent-99', role: 'x', description: 'y' }] }),
    ).rejects.toThrow(/Unknown entity/);
    expect(await snapshotFiles()).toBe(before);
    expect(await state(e)).toMatchObject({ phase: 'awaiting-close' });
  });

  it('finishes with phase done after the last batch', async () => {
    const e = await toAwaitingClose();
    await e.closeBatch({ summary: 's', roles: [] });
    await e.whenIdle();
    for (let i = 0; i < 2; i++) {
      await e.next();
      await e.whenIdle();
    }
    expect(await state(e)).toMatchObject({ batchId: 2, phase: 'awaiting-close' });
    await e.closeBatch({ summary: 'fin', roles: [] });
    expect(await state(e)).toMatchObject({ batchId: 2, phase: 'done' });
    expect(await readBatch(dir, 2)).toMatchObject({ status: 'closed', fromChapter: 7 });
  });
});

describe('changes made outside the app', () => {
  /** Reaches batch 1 chunk 2 with the loop in review, so a stale cache would be visible. */
  async function advance(e: ReviewEngine): Promise<void> {
    await e.start();
    await e.whenIdle();
    await e.next();
    await e.whenIdle();
    expect(await state(e)).toMatchObject({ batchId: 1, chunkId: 2 });
  }

  async function recreateProject(): Promise<void> {
    await initProject(dir);
    await writeProjectConfig(dir, { model: 'test-model', chunkSize: 2, batchSize: 6 });
    await writeEntities(dir, { version: 1, entities: [sirone, locked] });
  }

  it('starts from batch 1 chunk 1 when .nexus was deleted by hand and recreated while the engine lives', async () => {
    const e = await setup();
    await advance(e);
    await rm(join(dir, '.nexus'), { recursive: true });
    await recreateProject();
    const before = calls.length;

    expect((await e.status()).state).toBeNull();
    expect((await e.status()).totals.total).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      unpricedRuns: 0,
    });
    const started = await e.start();
    expect(started.state).toMatchObject({
      batchId: 1,
      chunkId: 1,
      phase: 'extracting',
      candidates: [],
      reviewedCount: 0,
    });
    await e.whenIdle();
    expect(calls.length).toBeGreaterThan(before);
    expect(calls[before]!.chapters).toEqual([1, 2]);
    expect(await readReviewState(dir)).toMatchObject({ batchId: 1, chunkId: 1 });
  });

  it('start() also recovers when the cache is stale and nothing asked for the status first', async () => {
    const e = await setup();
    await advance(e);
    await rm(join(dir, '.nexus'), { recursive: true });
    await recreateProject();
    const started = await e.start();
    expect(started.state).toMatchObject({ batchId: 1, chunkId: 1, phase: 'extracting' });
    await e.whenIdle();
  });

  it('a new engine after resetProject starts from batch 1 chunk 1 with no candidates', async () => {
    const e = await setup();
    await advance(e);
    await resetProject(dir, { now: new Date(2026, 0, 2, 3, 4, 5) });
    const fresh = engineFor();
    expect((await fresh.status()).state).toBeNull();
    const started = await fresh.start();
    expect(started.state).toMatchObject({
      batchId: 1,
      chunkId: 1,
      phase: 'extracting',
      candidates: [],
    });
    await fresh.whenIdle();
  });
});

describe('isBusy', () => {
  it('is true while a Gemini call is in flight and false once idle', async () => {
    const gate = deferred();
    handler = async () => {
      await gate.promise;
      return empty;
    };
    const e = await setup();
    expect(e.isBusy()).toBe(false);
    await e.start();
    expect(e.isBusy()).toBe(true);
    gate.release();
    await e.whenIdle();
    expect(e.isBusy()).toBe(false);
  });

  it('is true while a summary draft call is in flight', async () => {
    const e = await setup();
    await e.start();
    await e.whenIdle();
    for (let i = 0; i < 2; i++) {
      await e.next();
      await e.whenIdle();
    }
    expect((await state(e)).phase).toBe('awaiting-close');
    const gate = deferred();
    handler = async () => {
      await gate.promise;
      return { summary: 'resumen' };
    };
    const draft = e.summaryDraft();
    await vi.waitFor(() => expect(e.isBusy()).toBe(true));
    gate.release();
    await draft;
    expect(e.isBusy()).toBe(false);
  });
});

describe('task models', () => {
  const seen: { model: string; thinkingLevel?: string; summary: boolean }[] = [];
  const models = {
    extraction: { model: 'gemini-helium', fallback: 'gemini-4-hydrogen', thinkingLevel: 'medium' },
  } as const;

  beforeEach(() => {
    seen.length = 0;
  });

  async function setupWith(config: object): Promise<ReviewEngine> {
    const e = await setup();
    await writeProjectConfig(dir, { model: 'test-model', chunkSize: 2, batchSize: 6, ...config });
    return e;
  }
  const record = (r: GenerateRequest<unknown>, ch: number[]) =>
    seen.push({
      model: r.model,
      ...(r.thinkingLevel && { thinkingLevel: r.thinkingLevel }),
      summary: ch.length === 0,
    });

  it('extracts with the extraction model and thinking level', async () => {
    handler = (r, ch) => (record(r, ch), empty);
    const e = await setupWith({ models });
    await e.start();
    await e.whenIdle();
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen)
      expect(s).toMatchObject({ model: 'gemini-helium', thinkingLevel: 'medium' });
    expect((await listRuns(dir))[0]).toMatchObject({ model: 'gemini-helium' });
    expect((await e.status()).model).toBe('gemini-helium');
  });

  it('drafts the batch summary with the extraction model', async () => {
    handler = (r, ch) => (record(r, ch), ch.length === 0 ? { summary: 'R.' } : empty);
    const e = await setupWith({ models });
    await e.start();
    await e.whenIdle();
    for (let i = 0; i < 2; i++) {
      await e.next();
      await e.whenIdle();
    }
    seen.length = 0;
    await e.summaryDraft();
    expect(seen).toEqual([{ model: 'gemini-helium', thinkingLevel: 'medium', summary: true }]);
  });

  it('for a legacy project.json uses the single model with the recommended level when supported', async () => {
    handler = (r, ch) => (record(r, ch), empty);
    const e = await setupWith({ model: 'gemini-4-hydrogen' });
    await e.start();
    await e.whenIdle();
    expect(seen[0]).toMatchObject({ model: 'gemini-4-hydrogen', thinkingLevel: 'medium' });
  });

  it('runs the fallback when the primary fails and logs both runs with their own model', async () => {
    handler = (r, ch) => {
      record(r, ch);
      if (r.model === 'gemini-helium') throw new Error('HTTP 503');
      return empty;
    };
    const e = await setupWith({ models });
    await e.start();
    await e.whenIdle();
    const first = (await listRuns(dir)).filter((r) => r.chunk.chunkId === 1);
    expect(first.map((r) => [r.model, r.error === undefined])).toEqual([
      ['gemini-helium', false],
      ['gemini-4-hydrogen', true],
    ]);
    expect(first.map((r) => r.id)).toEqual([...new Set(first.map((r) => r.id))]);
    expect(await state(e)).toMatchObject({ phase: 'reviewing' });
    expect((await e.status()).model).toBe('gemini-4-hydrogen');
  });

  it('does not run the fallback when the primary succeeds', async () => {
    handler = (r, ch) => (record(r, ch), empty);
    const e = await setupWith({ models });
    await e.start();
    await e.whenIdle();
    expect(seen.every((s) => s.model === 'gemini-helium')).toBe(true);
  });

  it('goes to error when primary and fallback both fail', async () => {
    handler = () => {
      throw new Error('HTTP 503');
    };
    const e = await setupWith({ models });
    await e.start();
    await e.whenIdle();
    expect(await state(e)).toMatchObject({ phase: 'error', error: 'HTTP 503' });
    expect((await listRuns(dir)).map((r) => r.model)).toEqual([
      'gemini-helium',
      'gemini-4-hydrogen',
    ]);
  });

  it('keeps the tokens of a run with an unknown model and skips its cost in the totals', async () => {
    handler = () => empty;
    const e = await setup(); // model 'test-model' is not in the catalog
    await e.start();
    await e.whenIdle();
    const t = (await e.status()).totals.total;
    expect(t.inputTokens).toBeGreaterThan(0);
    expect(t.costUsd).toBe(0);
    expect(t.unpricedRuns).toBe((await listRuns(dir)).length);
    expect(t.unpricedRuns).toBeGreaterThan(0);
    expect((await listRuns(dir))[0]).not.toHaveProperty('costUsd');
  });
});
