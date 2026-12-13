import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initProject, writeBatch, writeEntities } from '../storage';
import { ExportFormat, ExportScopeInput, previewGlossary, renderExport } from './export';

let root: string;
let dir: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'export-'));
  dir = join(root, 'Mi Novela');
  await initProject(dir);
  await seed();
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function seed(): Promise<void> {
  await writeEntities(dir, {
    version: 1,
    entities: [
      {
        id: 'ent-1',
        type: 'character',
        hangul: '시로네',
        hangulVariants: [],
        nameEs: 'Shirone',
        nameOverrides: [{ fromBatch: 2, nameEs: 'Sirone' }],
        firstSeenChapter: 1,
        chaptersSeen: [1],
        status: 'approved',
      },
    ],
  });
  for (const [batchId, from, to] of [
    [1, 1, 25],
    [2, 26, 50],
  ] as const) {
    await writeBatch(dir, {
      batchId,
      fromChapter: from,
      toChapter: to,
      status: 'closed',
      summary: `Resumen ${batchId}`,
      entries: [{ entityId: 'ent-1', role: `Rol ${batchId}`, description: '', state: '' }],
      newEntityIds: batchId === 1 ? ['ent-1'] : [],
    });
  }
}

describe('export', () => {
  it('previews the glossary of a batch with names resolved for it', async () => {
    const g = await previewGlossary(dir, { kind: 'batch', batchId: 2 });
    expect(g.entries).toMatchObject([{ nameEs: 'Sirone', role: 'Rol 2' }]);
    expect(g.summary).toBe('Resumen 2');
  });

  it('renders JSON and Markdown with the default file name', async () => {
    const json = await renderExport(dir, { kind: 'batch', batchId: 1 }, 'json');
    expect(json.fileName).toBe('mi-novela-glosario-lote-01.json');
    expect(JSON.parse(json.content)).toMatchObject({
      scope: { kind: 'batch', batchId: 1 },
      entities: [{ hangul: '시로네', nameEs: 'Shirone', role: 'Rol 1' }],
    });
    const md = await renderExport(dir, { kind: 'untilChapter', chapter: 30 }, 'md');
    expect(md.fileName).toBe('mi-novela-glosario-hasta-cap-0030.md');
    expect(md.content).toContain('| 시로네 | Sirone |');
  });

  it('rejects an unknown batch and writes nothing into the novel folder', async () => {
    const before = await readdir(dir);
    await expect(previewGlossary(dir, { kind: 'batch', batchId: 9 })).rejects.toThrow(
      /Unknown batch/,
    );
    expect(await readdir(dir)).toEqual(before);
  });

  it('validates scope and format input', () => {
    expect(ExportScopeInput.safeParse({ kind: 'batch', batchId: 0 }).success).toBe(false);
    expect(ExportScopeInput.safeParse({ kind: 'untilChapter', chapter: 1.5 }).success).toBe(false);
    expect(ExportScopeInput.safeParse({ kind: 'untilChapter', chapter: 10 }).success).toBe(true);
    expect(ExportFormat.safeParse('pdf').success).toBe(false);
  });
});
