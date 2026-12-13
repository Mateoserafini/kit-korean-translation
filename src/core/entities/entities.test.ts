import { describe, expect, it } from 'vitest';
import type { BatchSnapshot, Entity, EntityRegistry } from '../schemas';
import { nameForBatch } from '../names';
import {
  entityHistory,
  mergeEntities,
  remapBatchEntries,
  removeNameOverride,
  renameEntity,
  searchEntities,
  setEntityStatus,
  setNameOverride,
} from './index';

function ent(p: Partial<Entity> & { id: string }): Entity {
  return {
    type: 'character',
    hangul: '시로네',
    hangulVariants: [],
    nameEs: 'Shirone',
    nameOverrides: [],
    firstSeenChapter: 1,
    chaptersSeen: [1],
    status: 'pending',
    ...p,
  };
}
const reg = (...entities: Entity[]): EntityRegistry => ({ version: 1, entities });

const registry = reg(
  ent({ id: 'b', hangul: '아모르', nameEs: 'Amorg', firstSeenChapter: 5, status: 'locked' }),
  ent({
    id: 'a',
    hangul: '시로네',
    hangulVariants: ['시로'],
    nameEs: 'Shirone',
    fullNameEs: 'Shirone Arian',
    nameOverrides: [{ fromBatch: 3, nameEs: 'Sirone Ánima' }],
  }),
  ent({ id: 'c', type: 'skill', hangul: '블링크', nameEs: 'Blink', firstSeenChapter: 1 }),
);
const ids = (es: Entity[]) => es.map((e) => e.id);

describe('searchEntities', () => {
  it('empty query returns all in stable order (firstSeenChapter, then nameEs)', () => {
    expect(ids(searchEntities(registry, ''))).toEqual(['c', 'a', 'b']);
  });
  it('matches hangul, variants and particle-suffixed forms', () => {
    expect(ids(searchEntities(registry, '시로네'))).toEqual(['a']);
    expect(ids(searchEntities(registry, '시로'))).toEqual(['a']);
    expect(ids(searchEntities(registry, '시로네가'))).toEqual(['a']);
  });
  it('matches Spanish names ignoring accents and case, including overrides and full name', () => {
    expect(ids(searchEntities(registry, 'ANIMA'))).toEqual(['a']);
    expect(ids(searchEntities(registry, 'arian'))).toEqual(['a']);
    expect(ids(searchEntities(registry, 'amorg'))).toEqual(['b']);
  });
  it('filters by type and status', () => {
    expect(ids(searchEntities(registry, '', { type: 'skill' }))).toEqual(['c']);
    expect(ids(searchEntities(registry, '', { status: 'locked' }))).toEqual(['b']);
    expect(searchEntities(registry, 'zzz')).toEqual([]);
  });
});

const batch = (
  batchId: number,
  entityIds: string[],
  newIds: string[] = [],
  status: 'open' | 'closed' = 'closed',
): BatchSnapshot => ({
  batchId,
  fromChapter: (batchId - 1) * 25 + 1,
  toChapter: batchId * 25,
  status,
  summary: `s${batchId}`,
  entries: entityIds.map((entityId) => ({
    entityId,
    role: `rol${batchId}`,
    description: `d${batchId}`,
    state: 'vivo',
  })),
  newEntityIds: newIds,
});

describe('entityHistory', () => {
  it('lists batches in ascending order and skips batches without the entity', () => {
    const h = entityHistory('a', [batch(3, ['a']), batch(2, ['b']), batch(1, ['a'], ['a'])]);
    expect(h).toEqual([
      {
        batchId: 1,
        fromChapter: 1,
        toChapter: 25,
        status: 'closed',
        role: 'rol1',
        description: 'd1',
        state: 'vivo',
        isNew: true,
      },
      {
        batchId: 3,
        fromChapter: 51,
        toChapter: 75,
        status: 'closed',
        role: 'rol3',
        description: 'd3',
        state: 'vivo',
        isNew: false,
      },
    ]);
  });
});

describe('mergeEntities', () => {
  const r = reg(
    ent({
      id: 'k',
      hangul: '시로네',
      hangulVariants: ['시로'],
      firstSeenChapter: 10,
      chaptersSeen: [10, 12],
      status: 'locked',
      nameOverrides: [{ fromBatch: 4, nameEs: 'K4' }],
    }),
    ent({
      id: 'd',
      hangul: '시로',
      hangulVariants: ['시론', '시로네'],
      firstSeenChapter: 3,
      chaptersSeen: [3, 12],
      nameOverrides: [
        { fromBatch: 2, nameEs: 'D2' },
        { fromBatch: 4, nameEs: 'D4' },
      ],
    }),
  );
  it('unions data, removes drop and returns the remap (also on locked entities)', () => {
    const { registry: m, remap } = mergeEntities(r, 'k', 'd');
    expect(remap).toEqual({ from: 'd', to: 'k' });
    expect(m.entities).toHaveLength(1);
    expect(m.entities[0]).toMatchObject({
      id: 'k',
      status: 'locked',
      hangulVariants: ['시로', '시론'],
      chaptersSeen: [3, 10, 12],
      firstSeenChapter: 3,
      nameOverrides: [
        { fromBatch: 2, nameEs: 'D2' },
        { fromBatch: 4, nameEs: 'K4' },
      ],
    });
    expect(r.entities).toHaveLength(2);
  });
  it('throws on same id and unknown ids', () => {
    expect(() => mergeEntities(r, 'k', 'k')).toThrow('itself');
    expect(() => mergeEntities(r, 'k', 'zz')).toThrow('Unknown entity id: zz');
    expect(() => mergeEntities(r, 'zz', 'k')).toThrow('Unknown entity id: zz');
  });
  it('remapBatchEntries rewrites open batches only', () => {
    const remap = { from: 'd', to: 'k' };
    const open = remapBatchEntries(batch(1, ['d', 'x'], ['d'], 'open'), remap);
    expect(open.entries.map((e) => e.entityId)).toEqual(['k', 'x']);
    expect(open.newEntityIds).toEqual(['k']);
    const both = remapBatchEntries(batch(1, ['k', 'd'], ['k', 'd'], 'open'), remap);
    expect(both.entries.map((e) => e.entityId)).toEqual(['k']);
    expect(both.newEntityIds).toEqual(['k']);
    const closed = batch(1, ['d'], ['d']);
    expect(remapBatchEntries(closed, remap)).toBe(closed);
  });
});

describe('status, rename and overrides', () => {
  it('sets status and renames immutably', () => {
    const r1 = setEntityStatus(registry, 'a', 'locked');
    expect(r1.entities.find((e) => e.id === 'a')!.status).toBe('locked');
    expect(registry.entities.find((e) => e.id === 'a')!.status).toBe('pending');
    expect(renameEntity(registry, 'a', ' Siron ').entities.find((e) => e.id === 'a')!.nameEs).toBe(
      'Siron',
    );
    expect(() => renameEntity(registry, 'a', '  ')).toThrow();
  });
  it('throws clear errors on unknown ids', () => {
    expect(() => setEntityStatus(registry, 'x', 'locked')).toThrow('Unknown entity id: x');
    expect(() => renameEntity(registry, 'x', 'N')).toThrow('Unknown entity id: x');
    expect(() => setNameOverride(registry, 'x', 1, 'N')).toThrow('Unknown entity id: x');
    expect(() => removeNameOverride(registry, 'x', 1)).toThrow('Unknown entity id: x');
  });
  it('keeps overrides sorted, replaces the same fromBatch and works with nameForBatch', () => {
    let r = reg(ent({ id: 'a' }));
    r = setNameOverride(r, 'a', 5, 'Cinco');
    r = setNameOverride(r, 'a', 2, 'Dos');
    r = setNameOverride(r, 'a', 5, 'Cinco bis');
    const e = r.entities[0]!;
    expect(e.nameOverrides).toEqual([
      { fromBatch: 2, nameEs: 'Dos' },
      { fromBatch: 5, nameEs: 'Cinco bis' },
    ]);
    expect([1, 2, 4, 5, 9].map((b) => nameForBatch(e, b))).toEqual([
      'Shirone',
      'Dos',
      'Dos',
      'Cinco bis',
      'Cinco bis',
    ]);
    const e2 = removeNameOverride(r, 'a', 2).entities[0]!;
    expect(nameForBatch(e2, 3)).toBe('Shirone');
    expect(() => setNameOverride(r, 'a', 0, 'N')).toThrow('Invalid fromBatch');
  });
});
