import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_STYLE_GUIDE, type BatchSnapshot } from '@core/index';
import {
  addNovel,
  appendRun,
  initProject,
  listBatches,
  listChapters,
  listNovels,
  listRuns,
  readBatch,
  readChapter,
  readEntities,
  readProjectConfig,
  readReviewState,
  readStyleGuide,
  removeNovel,
  touchNovel,
  writeBatch,
  writeEntities,
  writeProjectConfig,
  writeReviewState,
  writeStyleGuide,
} from './index';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kit-storage-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const nexus = (...p: string[]) => join(dir, '.nexus', ...p);
const text = (...p: string[]) => readFile(nexus(...p), 'utf8');

const batch = (over: Partial<BatchSnapshot> = {}): BatchSnapshot => ({
  batchId: 1,
  fromChapter: 1,
  toChapter: 25,
  status: 'open',
  summary: 'resumen',
  entries: [{ entityId: 'e1', role: 'rol', description: 'desc', state: 'vivo' }],
  newEntityIds: ['e1'],
  ...over,
});

const entity = {
  id: 'e1',
  type: 'character' as const,
  hangul: '시로네',
  hangulVariants: [],
  nameEs: 'Shirone',
  nameOverrides: [],
  firstSeenChapter: 1,
  chaptersSeen: [1],
  status: 'approved' as const,
};

const run = {
  chunk: { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 5 },
  model: 'gemini-4-hydrogen',
  inputTokens: 10,
  outputTokens: 5,
  costUsd: 0.1,
  finishReason: 'STOP',
  startedAt: '2026-01-01T00:00:00.000Z',
  durationMs: 12,
};

describe('initProject', () => {
  it('creates the .nexus layout with defaults', async () => {
    await initProject(dir);
    expect(JSON.parse(await text('project.json'))).toEqual({
      model: 'gemini-4-hydrogen',
      chunkSize: 5,
      batchSize: 25,
    });
    expect(await text('style-guide.md')).toBe(DEFAULT_STYLE_GUIDE);
    expect(JSON.parse(await text('entities.json'))).toEqual({ version: 1, entities: [] });
    expect(await readdir(nexus('batches'))).toEqual([]);
    expect(await readdir(nexus('runs'))).toEqual([]);
  });

  it('is idempotent and never overwrites existing files', async () => {
    await initProject(dir);
    await writeStyleGuide(dir, 'mi guía');
    await writeProjectConfig(dir, { model: 'otro', chunkSize: 3, batchSize: 10 });
    await writeEntities(dir, { version: 1, entities: [entity] });
    await initProject(dir);
    expect(await readStyleGuide(dir)).toBe('mi guía');
    expect((await readProjectConfig(dir)).model).toBe('otro');
    expect((await readEntities(dir)).entities).toHaveLength(1);
  });
});

describe('round trips', () => {
  beforeEach(() => initProject(dir));

  it('project config, style guide, entities', async () => {
    const config = await writeProjectConfig(dir, { model: 'm', chunkSize: 2, batchSize: 4 });
    expect(await readProjectConfig(dir)).toEqual(config);
    await writeStyleGuide(dir, '# hola');
    expect(await readStyleGuide(dir)).toBe('# hola');
    const reg = await writeEntities(dir, { version: 1, entities: [entity] });
    expect(await readEntities(dir)).toEqual(reg);
  });

  it('batches by id and list in order', async () => {
    expect(await readBatch(dir, 1)).toBeNull();
    await writeBatch(dir, batch({ batchId: 2, fromChapter: 26, toChapter: 50 }));
    await writeBatch(dir, batch());
    expect(await readBatch(dir, 1)).toEqual(batch());
    expect((await listBatches(dir)).map((b) => b.batchId)).toEqual([1, 2]);
    expect(await readdir(nexus('batches'))).toEqual(['batch_01.json', 'batch_02.json']);
  });

  it('open batch can be rewritten', async () => {
    await writeBatch(dir, batch());
    await writeBatch(dir, batch({ summary: 'nuevo' }));
    expect((await readBatch(dir, 1))?.summary).toBe('nuevo');
  });

  it('review state is null when absent, then round-trips', async () => {
    expect(await readReviewState(dir)).toBeNull();
    const state = { batchId: 1, chunkId: 2, candidates: [], preExtracted: null };
    await writeReviewState(dir, state);
    expect(await readReviewState(dir)).toEqual(state);
  });

  it('run logs append as consecutive NNNN.json', async () => {
    expect(await listRuns(dir)).toEqual([]);
    const a = await appendRun(dir, run);
    const b = await appendRun(dir, run);
    expect([a.id, b.id]).toEqual([1, 2]);
    expect(await readdir(nexus('runs'))).toEqual(['0001.json', '0002.json']);
    expect((await listRuns(dir)).map((r) => r.id)).toEqual([1, 2]);
  });
});

describe('validation and atomicity', () => {
  beforeEach(() => initProject(dir));

  it('invalid JSON throws naming the file and leaves it untouched', async () => {
    await writeFile(nexus('entities.json'), '{ broken');
    await expect(readEntities(dir)).rejects.toThrow(/entities\.json/);
    expect(await text('entities.json')).toBe('{ broken');
  });

  it('schema-invalid file throws naming the file and leaves it untouched', async () => {
    await writeFile(nexus('project.json'), '{"chunkSize":-1}');
    await expect(readProjectConfig(dir)).rejects.toThrow(/project\.json/);
    expect(await text('project.json')).toBe('{"chunkSize":-1}');
    await writeFile(nexus('batches', 'batch_01.json'), '{"batchId":"x"}');
    await expect(readBatch(dir, 1)).rejects.toThrow(/batch_01\.json/);
    await expect(writeBatch(dir, batch())).rejects.toThrow(/batch_01\.json/);
    expect(await text('batches', 'batch_01.json')).toBe('{"batchId":"x"}');
  });

  it('a valid save never overwrites a corrupt file on disk', async () => {
    await writeFile(nexus('entities.json'), '{ broken');
    await expect(writeEntities(dir, { version: 1, entities: [] })).rejects.toThrow(
      /entities\.json/,
    );
    expect(await text('entities.json')).toBe('{ broken');
    await writeFile(nexus('project.json'), '{"chunkSize":-1}');
    await expect(writeProjectConfig(dir, {})).rejects.toThrow(/project\.json/);
    expect(await text('project.json')).toBe('{"chunkSize":-1}');
  });

  it('invalid writes are rejected and change nothing', async () => {
    const before = await text('project.json');
    await expect(writeProjectConfig(dir, { chunkSize: 0 })).rejects.toThrow(/project\.json/);
    await expect(writeEntities(dir, { version: 2 })).rejects.toThrow(/entities\.json/);
    expect(await text('project.json')).toBe(before);
    expect(await text('entities.json')).toContain('"entities": []');
  });

  it('atomic writes leave no temp files', async () => {
    await writeProjectConfig(dir, { model: 'm', chunkSize: 1, batchSize: 1 });
    await writeStyleGuide(dir, 'x');
    await writeBatch(dir, batch());
    await appendRun(dir, run);
    for (const sub of ['', 'batches', 'runs']) {
      expect((await readdir(nexus(sub))).filter((n) => n.endsWith('.tmp'))).toEqual([]);
    }
  });
});

describe('closed batch', () => {
  it('cannot be rewritten and the stored file is unchanged', async () => {
    await initProject(dir);
    await writeBatch(dir, batch({ status: 'closed' }));
    const before = await text('batches', 'batch_01.json');
    await expect(writeBatch(dir, batch({ summary: 'cambio', status: 'open' }))).rejects.toThrow(
      /closed/,
    );
    await expect(writeBatch(dir, batch({ status: 'closed', summary: 'otro' }))).rejects.toThrow(
      /closed/,
    );
    expect(await text('batches', 'batch_01.json')).toBe(before);
  });
});

describe('chapters', () => {
  it('lists .txt chapters in numeric order, ignoring other files and folders', async () => {
    await writeFile(join(dir, 'Chapter - 10 - x.txt'), 'a');
    await writeFile(join(dir, 'Chapter - 2 - y.txt'), 'b');
    await writeFile(join(dir, 'notes.txt'), 'n');
    await writeFile(join(dir, 'Chapter - 3 - z.md'), 'n');
    await mkdir(join(dir, 'sub'));
    await writeFile(join(dir, 'sub', 'Chapter - 1 - w.txt'), 'n');
    const plan = await listChapters(dir);
    expect(plan.chapters.map((c) => c.number)).toEqual([2, 10]);
    expect(plan.batches).toHaveLength(1);
  });

  it('uses batch and chunk sizes from project.json', async () => {
    await initProject(dir);
    await writeProjectConfig(dir, { model: 'm', chunkSize: 1, batchSize: 1 });
    await writeFile(join(dir, 'Chapter - 1 - a.txt'), 'a');
    await writeFile(join(dir, 'Chapter - 2 - b.txt'), 'b');
    expect((await listChapters(dir)).batches).toHaveLength(2);
  });

  it('reads UTF-8 text and strips the BOM', async () => {
    await writeFile(join(dir, 'Chapter - 2 - y.txt'), '\uFEFF마법을 만나다');
    expect(await readChapter(dir, 2)).toBe('마법을 만나다');
    await expect(readChapter(dir, 3)).rejects.toThrow(/3/);
  });
});

describe('novel list', () => {
  it('adds, dedupes, touches and removes', async () => {
    const app = join(dir, 'appdata');
    const novel = join(dir, 'My Novel');
    expect(await listNovels(app)).toEqual([]);
    const first = await addNovel(app, novel, new Date('2026-01-01T00:00:00Z'));
    expect(first.title).toBe('My Novel');
    await addNovel(app, novel, new Date('2026-02-01T00:00:00Z'));
    const list = await listNovels(app);
    expect(list).toHaveLength(1);
    expect(list[0]?.lastOpenedAt).toBe('2026-02-01T00:00:00.000Z');
    await addNovel(app, join(dir, 'other'));
    expect(await listNovels(app)).toHaveLength(2);
    await touchNovel(app, novel, new Date('2026-03-01T00:00:00Z'));
    expect((await listNovels(app))[0]?.lastOpenedAt).toBe('2026-03-01T00:00:00.000Z');
    await expect(touchNovel(app, join(dir, 'nope'))).rejects.toThrow(/not in the list/);
    expect(await removeNovel(app, novel)).toHaveLength(1);
    expect((await listNovels(app))[0]?.path).toBe(join(dir, 'other'));
  });

  it('throws naming novels.json when it is corrupt and leaves it untouched', async () => {
    await writeFile(join(dir, 'novels.json'), 'nope');
    await expect(addNovel(dir, join(dir, 'x'))).rejects.toThrow(/novels\.json/);
    expect(await readFile(join(dir, 'novels.json'), 'utf8')).toBe('nope');
  });
});
