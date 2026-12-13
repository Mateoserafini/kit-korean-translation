import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BatchSnapshot, Candidate, Entity } from '@core/index';
import {
  initProject,
  readBatch,
  readEntities,
  readReviewState,
  writeBatch,
  writeEntities,
  writeReviewState,
} from '../storage';
import { createReviewEngine, type ReviewEngine } from './engine';
import type { ReviewStatus } from './types';

const entity = (
  id: string,
  hangul: string,
  nameEs: string,
  extra: Partial<Entity> = {},
): Entity => ({
  id,
  type: 'character',
  hangul,
  hangulVariants: [],
  nameEs,
  nameOverrides: [],
  firstSeenChapter: 1,
  chaptersSeen: [1],
  status: 'approved',
  ...extra,
});

const candidate = (id: string, matchedEntityId?: string): Candidate => ({
  id,
  hangul: '시로네',
  nameEs: 'Shirone',
  type: 'character',
  role: 'r',
  description: 'd',
  quotes: [],
  classification: 'match',
  ...(matchedEntityId && { matchedEntityId }),
});

const batch = (batchId: number, status: 'open' | 'closed', ids: string[]): BatchSnapshot => ({
  batchId,
  fromChapter: (batchId - 1) * 6 + 1,
  toChapter: batchId * 6,
  status,
  summary: `resumen ${batchId}`,
  entries: ids.map((entityId) => ({
    entityId,
    role: `rol ${entityId}`,
    description: 'd',
    state: '',
  })),
  newEntityIds: ids,
});

let dir: string;
let updates: ReviewStatus[];

function engine(): ReviewEngine {
  return createReviewEngine({
    novelDir: dir,
    onUpdate: (s) => updates.push(s),
    generate: () => Promise.reject(new Error('no Gemini call expected')),
  });
}

const read = (rel: string) => readFile(join(dir, '.nexus', rel), 'utf8');

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'engine-entities-'));
  updates = [];
  await initProject(dir);
  await writeEntities(dir, {
    version: 1,
    entities: [
      entity('ent-1', '시로네', 'Shirone'),
      entity('ent-2', '시로 네', 'Shiro', { chaptersSeen: [3], firstSeenChapter: 3 }),
      entity('ent-3', '에이미', 'Amy'),
    ],
  });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('queued entity edits', () => {
  it('renames globally, persists, returns the registry and pushes review:updated', async () => {
    const e = engine();
    const registry = await e.editEntities((r) => ({
      ...r,
      entities: r.entities.map((x) => (x.id === 'ent-1' ? { ...x, nameEs: 'Sirone' } : x)),
    }));
    expect(registry.entities.find((x) => x.id === 'ent-1')?.nameEs).toBe('Sirone');
    expect((await readEntities(dir)).entities.find((x) => x.id === 'ent-1')?.nameEs).toBe('Sirone');
    expect(updates.length).toBeGreaterThan(0);
  });

  it('rejects a change that fails and leaves the stored registry unchanged', async () => {
    const e = engine();
    const before = await read('entities.json');
    await expect(
      e.editEntities(() => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    // an invalid result is never written
    await expect(
      e.editEntities(() => ({ version: 1, entities: [{ id: '' } as unknown as Entity] })),
    ).rejects.toThrow();
    expect(await read('entities.json')).toBe(before);
    // the queue keeps working after a failure
    await expect(e.editEntities((r) => r)).resolves.toBeDefined();
  });

  it('runs concurrent edits one after another without losing any', async () => {
    const e = engine();
    const rename = (id: string, nameEs: string) =>
      e.editEntities((r) => ({
        ...r,
        entities: r.entities.map((x) => (x.id === id ? { ...x, nameEs } : x)),
      }));
    await Promise.all([rename('ent-1', 'A'), rename('ent-2', 'B'), rename('ent-3', 'C')]);
    expect((await readEntities(dir)).entities.map((x) => x.nameEs)).toEqual(['A', 'B', 'C']);
  });
});

describe('merge', () => {
  it('merges into an open batch, remaps pending candidates and leaves a closed batch byte-identical', async () => {
    await writeBatch(dir, batch(1, 'closed', ['ent-1', 'ent-2']));
    await writeBatch(dir, batch(2, 'open', ['ent-2', 'ent-3']));
    await writeReviewState(dir, {
      batchId: 2,
      chunkId: 1,
      phase: 'reviewing',
      reviewedCount: 0,
      candidates: [candidate('c1', 'ent-2'), candidate('c2', 'ent-3'), candidate('c3')],
      preExtracted: { batchId: 2, chunkId: 2, candidates: [candidate('c4', 'ent-2')] },
    });
    const closedBefore = await read('batches/batch_01.json');

    const registry = await engine().mergeEntity('ent-1', 'ent-2');

    expect(registry.entities.map((x) => x.id)).toEqual(['ent-1', 'ent-3']);
    expect(registry.entities[0]).toMatchObject({
      hangulVariants: ['시로 네'],
      chaptersSeen: [1, 3],
    });
    expect(await read('batches/batch_01.json')).toBe(closedBefore);
    expect(await readBatch(dir, 2)).toMatchObject({
      status: 'open',
      entries: [{ entityId: 'ent-1' }, { entityId: 'ent-3' }],
      newEntityIds: ['ent-1', 'ent-3'],
    });
    const state = await readReviewState(dir);
    expect(state?.candidates.map((c) => c.matchedEntityId)).toEqual(['ent-1', 'ent-3', undefined]);
    expect(state?.preExtracted?.candidates[0]?.matchedEntityId).toBe('ent-1');
    expect(updates.length).toBeGreaterThan(0);
  });

  it('works without a review state or batches', async () => {
    const registry = await engine().mergeEntity('ent-3', 'ent-1');
    expect(registry.entities.map((x) => x.id)).toEqual(['ent-2', 'ent-3']);
    expect(await readReviewState(dir)).toBeNull();
  });

  it('rejects unknown ids and self merges, changing nothing', async () => {
    await writeBatch(dir, batch(2, 'open', ['ent-2']));
    const e = engine();
    const before = [await read('entities.json'), await read('batches/batch_02.json')];
    await expect(e.mergeEntity('ent-1', 'ent-99')).rejects.toThrow(/Unknown entity/);
    await expect(e.mergeEntity('ent-1', 'ent-1')).rejects.toThrow(/itself/);
    expect([await read('entities.json'), await read('batches/batch_02.json')]).toEqual(before);
  });
});
