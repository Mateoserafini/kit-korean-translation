import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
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
  resetProject,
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

describe('resetProject', () => {
  const when = new Date(2026, 4, 17, 9, 5, 7); // local time
  const stamp = '2026-05-17_09-05-07';
  const exists = (p: string) =>
    stat(p).then(
      () => true,
      () => false,
    );

  async function populate(): Promise<void> {
    await initProject(dir);
    await writeBatch(dir, batch());
    await writeReviewState(dir, {
      batchId: 1,
      chunkId: 2,
      phase: 'reviewing',
      candidates: [],
      preExtracted: null,
      reviewedCount: 0,
    });
    await mkdir(join(dir, 'TRANSLATED_ES'));
    await writeFile(join(dir, 'TRANSLATED_ES', 'Novela - Arco (1) - Cap 0001.txt'), 'traducción');
    await writeFile(join(dir, 'Chapter - 1 - a.txt'), '가');
  }

  it('moves .nexus and the translations into a dated backup and recreates a fresh .nexus', async () => {
    await populate();
    const before = {
      batch: await text('batches', 'batch_01.json'),
      entities: await text('entities.json'),
      state: await text('review-state.json'),
    };
    const result = await resetProject(dir, { now: when });
    expect(result).toEqual({
      backupDir: join(dir, '.kit-backups', stamp),
      moved: ['.nexus', 'TRANSLATED_ES'],
      settings: 'kept',
    });
    const backup = (...p: string[]) => join(result.backupDir, ...p);
    // never deleted: byte-identical content in the backup
    expect(await readFile(backup('.nexus', 'batches', 'batch_01.json'), 'utf8')).toBe(before.batch);
    expect(await readFile(backup('.nexus', 'entities.json'), 'utf8')).toBe(before.entities);
    expect(await readFile(backup('.nexus', 'review-state.json'), 'utf8')).toBe(before.state);
    expect(
      await readFile(backup('TRANSLATED_ES', 'Novela - Arco (1) - Cap 0001.txt'), 'utf8'),
    ).toBe('traducción');
    // fresh project, translations folder gone from its place, chapters untouched
    expect(await exists(join(dir, 'TRANSLATED_ES'))).toBe(false);
    expect(await readReviewState(dir)).toBeNull();
    expect(await listBatches(dir)).toEqual([]);
    expect(await listRuns(dir)).toEqual([]);
    expect((await readEntities(dir)).entities).toEqual([]);
    expect(await readFile(join(dir, 'Chapter - 1 - a.txt'), 'utf8')).toBe('가');
  });

  it('works when the translations folder does not exist', async () => {
    await initProject(dir);
    const result = await resetProject(dir, { now: when });
    expect(result.moved).toEqual(['.nexus']);
    expect(await exists(join(result.backupDir, '.nexus', 'project.json'))).toBe(true);
    expect(await exists(join(dir, '.nexus', 'project.json'))).toBe(true);
  });

  it('uses the configured output folder, or the one passed in', async () => {
    await initProject(dir);
    await writeProjectConfig(dir, { translation: { outputDir: 'ES_OUT' } });
    await mkdir(join(dir, 'ES_OUT'));
    await mkdir(join(dir, 'TRANSLATED_ES'));
    const first = await resetProject(dir, { now: when });
    expect(first.moved).toEqual(['.nexus', 'ES_OUT']);
    expect(await exists(join(dir, 'TRANSLATED_ES'))).toBe(true);
    const second = await resetProject(dir, { now: when, outputDir: 'TRANSLATED_ES' });
    expect(second.moved).toEqual(['.nexus', 'TRANSLATED_ES']);
  });

  it('adds a suffix instead of merging when the backup name is taken', async () => {
    await initProject(dir);
    const first = await resetProject(dir, { now: when });
    await mkdir(join(dir, 'TRANSLATED_ES'));
    await writeFile(join(dir, 'TRANSLATED_ES', 'x.txt'), 'nuevo');
    const second = await resetProject(dir, { now: when });
    expect(first.backupDir).toBe(join(dir, '.kit-backups', stamp));
    expect(second.backupDir).toBe(join(dir, '.kit-backups', `${stamp}-2`));
    expect(await exists(join(first.backupDir, 'TRANSLATED_ES'))).toBe(false);
    expect(await readFile(join(second.backupDir, 'TRANSLATED_ES', 'x.txt'), 'utf8')).toBe('nuevo');
  });

  it('rejects an output folder that is not a plain folder name and moves nothing', async () => {
    await initProject(dir);
    for (const outputDir of ['..', '../x', 'a/b', '.nexus', 'C:']) {
      await expect(resetProject(dir, { now: when, outputDir })).rejects.toThrow();
    }
    expect(await exists(join(dir, '.kit-backups'))).toBe(false);
    expect(await exists(join(dir, '.nexus', 'project.json'))).toBe(true);
  });

  it('reports what was moved and where when a step fails halfway, without deleting or recreating', async () => {
    await initProject(dir);
    await mkdir(join(dir, 'TRANSLATED_ES'));
    await writeFile(join(dir, 'TRANSLATED_ES', 'x.txt'), 'traducción');
    const backupDir = join(dir, '.kit-backups', stamp);
    const failSecond = async (from: string, to: string) => {
      if (from.endsWith('TRANSLATED_ES')) throw new Error('EPERM: locked');
      await rename(from, to);
    };
    const error = await resetProject(dir, { now: when, rename: failSecond }).then(
      () => null,
      (e: Error) => e,
    );
    expect(error?.message).toContain('TRANSLATED_ES');
    expect(error?.message).toContain('EPERM: locked');
    expect(error?.message).toContain(backupDir);
    expect(error?.message).toContain('.nexus');
    // .nexus is in the backup, the translations never left, and nothing was recreated
    expect(await exists(join(backupDir, '.nexus', 'project.json'))).toBe(true);
    expect(await readFile(join(dir, 'TRANSLATED_ES', 'x.txt'), 'utf8')).toBe('traducción');
    expect(await exists(join(dir, '.nexus'))).toBe(false);
  });

  it('keeps the novel settings and the style guide, and starts the rest empty', async () => {
    await populate();
    const config = {
      model: 'otro-modelo',
      chunkSize: 3,
      batchSize: 10,
      translation: { spanishTitle: 'Mi novela', outputDir: 'ES_OUT', englishDir: 'Ingles' },
    };
    await writeProjectConfig(dir, config);
    await writeStyleGuide(dir, 'mi guía editada');
    await writeEntities(dir, { version: 1, entities: [entity] });
    await appendRun(dir, run);
    await mkdir(join(dir, 'ES_OUT'));
    const result = await resetProject(dir, { now: when });
    expect(result.settings).toBe('kept');
    expect(await readProjectConfig(dir)).toEqual(config);
    expect(await readStyleGuide(dir)).toBe('mi guía editada');
    expect(result.moved).toEqual(['.nexus', 'ES_OUT']);
    // copied, not moved: the backup keeps its own copies
    expect(await readFile(join(result.backupDir, '.nexus', 'style-guide.md'), 'utf8')).toBe(
      'mi guía editada',
    );
    expect(await exists(join(result.backupDir, '.nexus', 'project.json'))).toBe(true);
    expect((await readEntities(dir)).entities).toEqual([]);
    expect(await listBatches(dir)).toEqual([]);
    expect(await listRuns(dir)).toEqual([]);
    expect(await readReviewState(dir)).toBeNull();
    expect(await exists(nexus('arcs.json'))).toBe(false);
  });

  it('falls back to defaults and says so when project.json is invalid or missing', async () => {
    await initProject(dir);
    await writeStyleGuide(dir, 'guía');
    await writeFile(nexus('project.json'), '{"chunkSize":-1}');
    const invalid = await resetProject(dir, { now: when });
    expect(invalid.settings).toBe('defaults');
    expect((await readProjectConfig(dir)).model).toBe('gemini-4-hydrogen');
    expect(await readFile(join(invalid.backupDir, '.nexus', 'project.json'), 'utf8')).toBe(
      '{"chunkSize":-1}',
    );
    expect(await readStyleGuide(dir)).toBe('guía');

    await rm(nexus('project.json'));
    await rm(nexus('style-guide.md'));
    const missing = await resetProject(dir, { now: when });
    expect(missing.settings).toBe('defaults');
    expect(await readStyleGuide(dir)).toBe(DEFAULT_STYLE_GUIDE);
  });

  it('rejects every unsafe output folder, moving nothing and creating no backups folder', async () => {
    await populate();
    for (const outputDir of ['..', '../x', '.nexus', '.kit-backups', 'a/b', 'C:\\x', '']) {
      await expect(resetProject(dir, { now: when, outputDir })).rejects.toThrow();
    }
    expect(await exists(join(dir, '.kit-backups'))).toBe(false);
    expect(await exists(join(dir, '.nexus', 'project.json'))).toBe(true);
    expect(await exists(join(dir, 'TRANSLATED_ES'))).toBe(true);
  });

  it('keeps the first backup intact when a second reset with the same date fails on the second move', async () => {
    await populate();
    const first = await resetProject(dir, { now: when });
    expect(first.backupDir).toBe(join(dir, '.kit-backups', stamp));
    await mkdir(join(dir, 'TRANSLATED_ES'));
    await writeFile(join(dir, 'TRANSLATED_ES', 'x.txt'), 'nueva');
    const failSecond = async (from: string, to: string) => {
      if (from.endsWith('TRANSLATED_ES')) throw new Error('EPERM: locked');
      await rename(from, to);
    };
    const error = await resetProject(dir, { now: when, rename: failSecond }).then(
      () => null,
      (e: Error) => e,
    );
    const secondDir = join(dir, '.kit-backups', `${stamp}-2`);
    expect(error?.message).toContain(secondDir);
    expect(error?.message).toContain('Ya movido a');
    expect(error?.message).toContain('.nexus');
    expect(await exists(join(secondDir, '.nexus', 'project.json'))).toBe(true);
    expect(await readFile(join(dir, 'TRANSLATED_ES', 'x.txt'), 'utf8')).toBe('nueva');
    expect(
      await readFile(
        join(first.backupDir, 'TRANSLATED_ES', 'Novela - Arco (1) - Cap 0001.txt'),
        'utf8',
      ),
    ).toBe('traducción');
    expect(await exists(join(first.backupDir, '.nexus', 'batches', 'batch_01.json'))).toBe(true);
  });

  it('listChapters ignores the .kit-backups folder', async () => {
    await initProject(dir);
    await writeFile(join(dir, 'Chapter - 1 - a.txt'), '가');
    await resetProject(dir, { now: when });
    await mkdir(join(dir, '.kit-backups', 'x'), { recursive: true });
    await writeFile(join(dir, '.kit-backups', 'x', 'Chapter - 9 - z.txt'), '나');
    expect((await listChapters(dir)).chapters.map((c) => c.number)).toEqual([1]);
  });
});
