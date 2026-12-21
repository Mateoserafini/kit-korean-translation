import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Entity, GeminiResult, TranslationResult } from '@core/index';
import { createReviewEngine, type ReviewEngine } from '../engine/engine';
import type { GenerateRequest } from '../gemini/client';
import {
  initProject,
  listRuns,
  readArcTitles,
  readProjectConfig,
  resetProject,
  writeBatch,
  writeEntities,
  writeProjectConfig,
} from '../storage';
import { createTranslationRunner, type TranslationRunner } from './runner';

const shirone: Entity = {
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

const KO = [
  'Chapter - 1 - 마법 (1) 4.txt',
  'Chapter - 2 - 마법 (2) 4.txt',
  'Chapter - 3 - 새 시작(1).txt',
  'Chapter - 4 - 새 시작(2).txt',
  'Chapter - 5 - 끝⑴.txt',
  'Chapter - 6 - 끝⑵.txt',
];
const ok = (body: string, arcTitleEs = 'Modelo', inputTokens = 100, outputTokens = 50) =>
  ({
    ok: true,
    data: { arcTitleEs, body },
    usage: { inputTokens, outputTokens },
    finishReason: 'STOP',
    durationMs: 1,
  }) satisfies GeminiResult<TranslationResult>;

type Reply = (req: GenerateRequest<unknown>, chapter: number) => Promise<GeminiResult<unknown>>;

let root: string;
let novel: string;
let outDir: string;
let engine: ReviewEngine;
let runner: TranslationRunner;
let prompts: { chapter: number; system: string; user: string }[];
let reply: Reply;

function build(): void {
  const generate = async <T>(req: GenerateRequest<T>): Promise<GeminiResult<T>> => {
    const chapter = Number(/# Capítulo (\d+)/.exec(req.prompt)?.[1]);
    prompts.push({ chapter, system: req.systemInstruction ?? '', user: req.prompt });
    return (await reply(req as GenerateRequest<unknown>, chapter)) as GeminiResult<T>;
  };
  engine = createReviewEngine({ novelDir: novel, generate });
  runner = createTranslationRunner({
    novelDir: novel,
    generate,
    recordRun: (result, info) => engine.recordRun(result, info),
  });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'kit-translation-'));
  novel = join(root, 'Novela');
  outDir = join(novel, 'TRANSLATED_ES');
  await mkdir(novel);
  await initProject(novel);
  await writeProjectConfig(novel, { model: 'test-model', chunkSize: 1, batchSize: 2 });
  for (const name of KO) await writeFile(join(novel, name), `코리안 ${name}`, 'utf8');
  await writeEntities(novel, { version: 1, entities: [shirone] });
  for (const batchId of [1, 2, 3]) {
    await writeBatch(novel, {
      batchId,
      fromChapter: batchId * 2 - 1,
      toChapter: batchId * 2,
      status: batchId < 3 ? 'closed' : 'open',
      summary: 's',
      entries: [{ entityId: 'ent-1', role: 'protagonista', description: 'd', state: 'vivo' }],
      newEntityIds: [],
    });
  }
  prompts = [];
  reply = async (_req, chapter) => ok(`Cuerpo ${chapter}.`, `Arco ${chapter}`);
  build();
  await runner.setConfig({ spanishTitle: 'Novela ES' });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const files = async () => (await readdir(outDir).catch(() => [])).sort();

describe('start', () => {
  it('queues only closed-batch chapters without translation and reports the rest', async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, 'Novela ES - Previo (2) - Cap 0002.txt'), 'viejo', 'utf8');
    const r = await runner.start([1, 2, 5, 99]);
    expect(r.queued).toEqual([1]);
    expect(r.skipped).toEqual([
      { chapter: 2, reason: 'already-translated' },
      { chapter: 5, reason: 'batch-open' },
      { chapter: 99, reason: 'unknown-chapter' },
    ]);
    await runner.whenIdle();
    expect(prompts.map((p) => p.chapter)).toEqual([1]);
  });

  it('writes the exact file name and content', async () => {
    reply = async () => ok('Primera.\n\n—Hola.\n\n', 'Conocer la magia');
    await runner.start([1]);
    await runner.whenIdle();
    expect(await files()).toEqual(['Novela ES - Conocer la magia (1) - Cap 0001.txt']);
    expect(
      await readFile(join(outDir, 'Novela ES - Conocer la magia (1) - Cap 0001.txt'), 'utf8'),
    ).toBe('[1] Conocer la magia (1)\n\nPrimera.\n\n—Hola.\n');
    expect(await runner.readTranslation(1)).toBe(
      '[1] Conocer la magia (1)\n\nPrimera.\n\n—Hola.\n',
    );
    expect(await runner.readTranslation(2)).toBeNull();
    expect((await runner.status()).runner.done).toEqual([1]);
  });

  it('asks for the Spanish title when there is none to use', async () => {
    const other = join(root, 'Otra');
    await mkdir(other);
    await initProject(other);
    await writeProjectConfig(other, { batchSize: 2 });
    await writeFile(join(other, 'Chapter - 1 - 가.txt'), 'x', 'utf8');
    await writeBatch(other, {
      batchId: 1,
      fromChapter: 1,
      toChapter: 1,
      status: 'closed',
      summary: '',
      entries: [],
      newEntityIds: [],
    });
    const bare = createTranslationRunner({
      novelDir: other,
      generate: async () => ({ ok: false, error: 'no', durationMs: 0 }),
      recordRun: async () => {
        throw new Error('unused');
      },
    });
    await expect(bare.start([1])).rejects.toThrow(/título de la novela en español/i);
  });
});

describe('arc titles and existing translations', () => {
  it('infers the title and seeds arcs.json from existing translations on first use', async () => {
    const cfg = await readProjectConfig(novel);
    await writeProjectConfig(novel, { ...cfg, translation: { outputDir: 'TRANSLATED_ES' } });
    await mkdir(outDir);
    await writeFile(join(outDir, 'Mi Novela - Arco previo (1) - Cap 0001.txt'), 'viejo', 'utf8');
    expect((await readArcTitles(novel))?.arcs ?? {}).toEqual({});
    expect((await runner.status()).config.spanishTitle).toBe('Mi Novela');
    reply = async () => ok('Cuerpo.', 'Otro título del modelo');
    await runner.start([2]);
    await runner.whenIdle();
    expect(await files()).toContain('Mi Novela - Arco previo (2) - Cap 0002.txt');
    expect((await readArcTitles(novel))?.arcs).toEqual({ 마법: 'Arco previo' });
    expect(prompts[0]!.user).toContain('usa exactamente este título de arco: Arco previo');
  });

  it('reuses the arc title of the first part for later parts, and sends the previous tail', async () => {
    reply = async (_r, chapter) => ok(`Cuerpo ${chapter}.`, chapter === 1 ? 'Primero' : 'Distinto');
    await runner.start([1, 2]);
    await runner.whenIdle();
    expect(await files()).toEqual([
      'Novela ES - Primero (1) - Cap 0001.txt',
      'Novela ES - Primero (2) - Cap 0002.txt',
    ]);
    expect((await readArcTitles(novel))?.arcs).toEqual({ 마법: 'Primero' });
    expect(prompts[0]!.user).toContain('propón un título de arco en español');
    expect(prompts[1]!.user).toContain('usa exactamente este título de arco: Primero');
    expect(prompts[1]!.user).toContain('Cuerpo 1.');
    expect(prompts[1]!.user).toContain('muestra de tono');
  });
});

describe('failures and logs', () => {
  it('never overwrites a file that appeared meanwhile', async () => {
    const mine = join(outDir, 'Novela ES - Otro (1) - Cap 0001.txt');
    reply = async () => {
      await mkdir(outDir, { recursive: true });
      await writeFile(mine, 'del usuario', 'utf8');
      return ok('Nueva.');
    };
    await runner.start([1]);
    await runner.whenIdle();
    expect(await readFile(mine, 'utf8')).toBe('del usuario');
    expect(await files()).toEqual(['Novela ES - Otro (1) - Cap 0001.txt']);
    const s = await runner.status();
    expect(s.runner.done).toEqual([]);
    expect(s.runner.failed).toHaveLength(1);
    expect(s.runner.failed[0]!.chapter).toBe(1);
    expect((await readArcTitles(novel))?.arcs ?? {}).toEqual({});
  });

  it('records MAX_TOKENS as failed, writes nothing and logs the run', async () => {
    reply = async () => ({
      ok: false,
      error: 'finishReason MAX_TOKENS',
      usage: { inputTokens: 1000, outputTokens: 2000 },
      finishReason: 'MAX_TOKENS',
      durationMs: 5,
    });
    await runner.start([1]);
    await runner.whenIdle();
    expect(await files()).toEqual([]);
    const s = await runner.status();
    expect(s.runner.failed).toEqual([{ chapter: 1, error: 'finishReason MAX_TOKENS' }]);
    expect(s.runner.done).toEqual([]);
    const runs = await listRuns(novel);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      kind: 'translation',
      finishReason: 'MAX_TOKENS',
      error: 'finishReason MAX_TOKENS',
      model: 'test-model',
      inputTokens: 1000,
      outputTokens: 2000,
      chunk: { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 1 },
    });
    expect((await readArcTitles(novel))?.arcs ?? {}).toEqual({});
  });

  it('records a thrown generate as failed', async () => {
    reply = async () => {
      throw new Error('boom');
    };
    await runner.start([1]);
    await runner.whenIdle();
    expect((await runner.status()).runner.failed).toEqual([{ chapter: 1, error: 'boom' }]);
    expect(await files()).toEqual([]);
  });

  it('logs every call with cost and totals, without mixing them into the review totals', async () => {
    // a model with a known price: costs are never estimated for unknown ones
    await writeProjectConfig(novel, { model: 'gemini-4-hydrogen', chunkSize: 1, batchSize: 2 });
    await runner.setConfig({ spanishTitle: 'Novela ES' });
    reply = async (_r, chapter) => ok('c', 'A', chapter === 1 ? 1000 : 2000, 500);
    await runner.start([1, 3]);
    await runner.whenIdle();
    const s = await runner.status();
    expect(s.totals.total.inputTokens).toBe(3000);
    expect(s.totals.total.outputTokens).toBe(1000);
    expect(s.totals.total.costUsd).toBeGreaterThan(0);
    expect(s.totals.lastChapter).toMatchObject({ inputTokens: 2000, outputTokens: 500 });
    expect((await engine.status()).totals.total.inputTokens).toBe(0);
  });

  it('appends run logs through the engine without id collisions while it logs too', async () => {
    const info = {
      chunk: { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 1 },
      model: 'm',
      startedAt: new Date().toISOString(),
      kind: 'summary' as const,
    };
    const extra = Array.from({ length: 6 }, () =>
      engine.recordRun({ ok: false, error: 'x', durationMs: 1 }, info),
    );
    await runner.start([1, 2, 3, 4]);
    await Promise.all(extra);
    await runner.whenIdle();
    const runs = await listRuns(novel);
    expect(runs).toHaveLength(10);
    expect(new Set(runs.map((r) => r.id)).size).toBe(10);
    expect(runs.filter((r) => r.kind === 'translation')).toHaveLength(4);
  });
});

describe('pause, resume and cancel', () => {
  function gate() {
    let release!: () => void;
    const promise = new Promise<void>((r) => (release = r));
    return { promise, release };
  }

  it('pause lets the in-flight chapter finish and keeps the rest queued until resume', async () => {
    const g = gate();
    reply = async (_r, chapter) => {
      if (chapter === 1) await g.promise;
      return ok(`Cuerpo ${chapter}.`);
    };
    await runner.start([1, 2, 3]);
    const paused = await runner.pause();
    expect(paused.runner.paused).toBe(true);
    expect(paused.runner.current).toBe(1);
    g.release();
    await runner.whenIdle();
    let s = await runner.status();
    expect(s.runner).toMatchObject({ running: false, paused: true, queue: [2, 3], done: [1] });
    expect(prompts.map((p) => p.chapter)).toEqual([1]);
    await runner.resume();
    await runner.whenIdle();
    s = await runner.status();
    expect(s.runner).toMatchObject({ running: false, paused: false, queue: [], done: [1, 2, 3] });
  });

  it('cancel clears the queue; the in-flight chapter finishes', async () => {
    const g = gate();
    reply = async (_r, chapter) => {
      if (chapter === 1) await g.promise;
      return ok(`Cuerpo ${chapter}.`);
    };
    await runner.start([1, 2, 3]);
    const cancelled = await runner.cancel();
    expect(cancelled.runner.queue).toEqual([]);
    g.release();
    await runner.whenIdle();
    const s = await runner.status();
    expect(s.runner.done).toEqual([1]);
    expect(s.runner.running).toBe(false);
    expect(prompts.map((p) => p.chapter)).toEqual([1]);
  });

  it('does not queue a chapter twice', async () => {
    const g = gate();
    reply = async () => {
      await g.promise;
      return ok('c');
    };
    await runner.start([1, 2]);
    const again = await runner.start([2, 3]);
    expect(again.queued).toEqual([3]);
    expect(again.skipped).toEqual([{ chapter: 2, reason: 'already-queued' }]);
    g.release();
    await runner.whenIdle();
  });
});

describe('English reference and config', () => {
  it('works without an English folder', async () => {
    await runner.start([1]);
    await runner.whenIdle();
    expect(prompts[0]!.user).not.toContain('# Texto en inglés');
    expect((await runner.status()).config.englishDir).toBeNull();
  });

  it('uses the sibling "<novel> Translated" folder, matched by chapter number', async () => {
    const english = `${novel} Translated`;
    await mkdir(english);
    await writeFile(join(english, 'Chapter - 1 - Meet the Magic (1) 4.txt'), 'English one', 'utf8');
    await runner.start([1, 2]);
    await runner.whenIdle();
    expect(prompts[0]!.user).toContain('# Texto en inglés');
    expect(prompts[0]!.user).toContain('English one');
    expect(prompts[1]!.user).not.toContain('# Texto en inglés');
    expect((await runner.status()).config.englishDir).toBe(english);
  });

  it('honors an explicit englishDir and outputDir', async () => {
    const other = join(root, 'EN');
    await mkdir(other);
    await writeFile(join(other, 'Chapter - 1 - X.txt'), 'Elsewhere', 'utf8');
    await runner.setConfig({ englishDir: other, outputDir: 'ES_OUT' });
    await runner.start([1]);
    await runner.whenIdle();
    expect(prompts[0]!.user).toContain('Elsewhere');
    expect(await readdir(join(novel, 'ES_OUT'))).toHaveLength(1);
  });

  it('setConfig validates and persists; an invalid value changes nothing', async () => {
    await expect(runner.setConfig({ outputDir: '../fuera' })).rejects.toThrow();
    expect((await readProjectConfig(novel)).translation).toEqual({
      spanishTitle: 'Novela ES',
      outputDir: 'TRANSLATED_ES',
    });
    const s = await runner.setConfig({ outputDir: 'ES2' });
    expect(s.config).toMatchObject({ spanishTitle: 'Novela ES', outputDir: 'ES2' });
  });

  it('lists every chapter with its batch and translation', async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, 'Novela ES - A (1) - Cap 0003.txt'), 'x', 'utf8');
    const s = await runner.status();
    expect(s.chapters.map((c) => [c.number, c.batchId, c.batchClosed, c.translatedFile])).toEqual([
      [1, 1, true, undefined],
      [2, 1, true, undefined],
      [3, 2, true, 'Novela ES - A (1) - Cap 0003.txt'],
      [4, 2, true, undefined],
      [5, 3, false, undefined],
      [6, 3, false, undefined],
    ]);
  });
});

describe('isBusy', () => {
  it('is true while a chapter is being translated and false once idle', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    reply = async (_req, chapter) => {
      await gate;
      return ok(`Cuerpo ${chapter}.`);
    };
    expect(runner.isBusy()).toBe(false);
    await runner.start([1]);
    expect(runner.isBusy()).toBe(true);
    release();
    await runner.whenIdle();
    expect(runner.isBusy()).toBe(false);
  });
});

describe('after a project reset', () => {
  it('a new runner sees no translated chapters and no previous runs', async () => {
    await runner.start([1]);
    await runner.whenIdle();
    expect((await runner.status()).chapters[0]!.translatedFile).toBeDefined();
    await resetProject(novel, { now: new Date(2026, 0, 2, 3, 4, 5) });
    expect(await readdir(join(novel, '.kit-backups'))).toHaveLength(1);
    build();
    const status = await runner.status();
    expect(status.chapters.every((c) => c.translatedFile === undefined)).toBe(true);
    expect(status.runner).toMatchObject({ running: false, queue: [], done: [], failed: [] });
    expect(status.totals.total.costUsd).toBe(0);
    // settings survive the reset (decisiones.md, sesión 5): the title stays
    expect(status.config.spanishTitle).toBe('Novela ES');
  });
});

describe('task models', () => {
  const models = {
    translation: { model: 'gemini-helium', fallback: 'gemini-4-hydrogen', thinkingLevel: 'low' },
  } as const;
  const used: { model: string; thinkingLevel?: string | undefined }[] = [];

  beforeEach(async () => {
    used.length = 0;
    await writeProjectConfig(novel, { model: 'test-model', chunkSize: 1, batchSize: 2, models });
    await runner.setConfig({ spanishTitle: 'Novela ES' });
  });

  it('translates with the translation model and thinking level and exposes it in the status', async () => {
    reply = async (req, chapter) => {
      used.push({ model: req.model, thinkingLevel: req.thinkingLevel });
      return ok('c', `A${chapter}`);
    };
    await runner.start([1]);
    await runner.whenIdle();
    expect(used).toEqual([{ model: 'gemini-helium', thinkingLevel: 'low' }]);
    expect((await runner.status()).model).toBe('gemini-helium');
    expect((await listRuns(novel))[0]).toMatchObject({
      model: 'gemini-helium',
      kind: 'translation',
    });
  });

  it('falls back when the primary fails, logging both runs with their own model', async () => {
    reply = async (req, chapter) => {
      used.push({ model: req.model });
      if (req.model === 'gemini-helium') return { ok: false, error: 'HTTP 503', durationMs: 1 };
      return ok('c', `A${chapter}`);
    };
    await runner.start([1]);
    await runner.whenIdle();
    expect(used.map((u) => u.model)).toEqual(['gemini-helium', 'gemini-4-hydrogen']);
    const runs = await listRuns(novel);
    expect(runs.map((r) => [r.model, r.error === undefined])).toEqual([
      ['gemini-helium', false],
      ['gemini-4-hydrogen', true],
    ]);
    expect((await runner.status()).model).toBe('gemini-4-hydrogen');
    expect((await runner.status()).runner.done).toEqual([1]);
  });

  it('fails the chapter when primary and fallback both fail', async () => {
    reply = async () => ({ ok: false, error: 'HTTP 503', durationMs: 1 });
    await runner.start([1]);
    await runner.whenIdle();
    expect((await runner.status()).runner.failed).toEqual([{ chapter: 1, error: 'HTTP 503' }]);
    expect(await listRuns(novel)).toHaveLength(2);
  });

  it('prices the run with the model actually used', async () => {
    reply = async (_r, chapter) => ok('c', `A${chapter}`, 100, 50);
    await runner.start([1]);
    await runner.whenIdle();
    const total = (await runner.status()).totals.total;
    expect(total).toMatchObject({ inputTokens: 100, outputTokens: 50 });
    expect(total.costUsd).toBeCloseTo((100 * 1.5 + 50 * 7.5) / 1_000_000);
    expect(total.unpricedRuns).toBe(0);
  });

  it('counts the runs of a model without a known price instead of costing them', async () => {
    await writeProjectConfig(novel, {
      model: 'test-model',
      chunkSize: 1,
      batchSize: 2,
      models: { translation: { model: 'test-model' } },
      translation: { spanishTitle: 'Novela ES', outputDir: 'TRANSLATED_ES' },
    });
    reply = async (_r, chapter) => ok('c', `A${chapter}`, 100, 50);
    await runner.start([1]);
    await runner.whenIdle();
    const { totals } = await runner.status();
    expect(totals.total).toMatchObject({ costUsd: 0, unpricedRuns: 1 });
    expect(totals.lastChapter).toMatchObject({ costUsd: 0, unpricedRuns: 1 });
  });
});
