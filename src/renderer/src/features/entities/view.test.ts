import { describe, expect, it } from 'vitest';
import type { Entity, EntityRegistry } from '@core/index';
import {
  countPending,
  filterEntities,
  mergeTargets,
  moveSelection,
  NO_FILTERS,
  parseOverride,
} from './view';

const e = (id: string, hangul: string, nameEs: string, extra: Partial<Entity> = {}): Entity => ({
  id,
  type: 'character',
  hangul,
  hangulVariants: [],
  nameEs,
  nameOverrides: [],
  firstSeenChapter: 1,
  chaptersSeen: [],
  status: 'approved',
  ...extra,
});
const registry: EntityRegistry = {
  version: 1,
  entities: [
    e('1', '시로네', 'Shirone'),
    e('2', '에이미', 'Amy', { firstSeenChapter: 2, status: 'pending' }),
    e('3', '윈드 커터', 'Wind Cutter', { type: 'skill', firstSeenChapter: 3, status: 'locked' }),
  ],
};

describe('filterEntities', () => {
  it('returns everything without filters and searches hangul and Spanish', () => {
    expect(filterEntities(registry, NO_FILTERS).map((x) => x.id)).toEqual(['1', '2', '3']);
    expect(filterEntities(registry, { ...NO_FILTERS, query: '시로네' }).map((x) => x.id)).toEqual([
      '1',
    ]);
    expect(filterEntities(registry, { ...NO_FILTERS, query: 'amy' }).map((x) => x.id)).toEqual([
      '2',
    ]);
  });

  it('combines type and status filters with the query', () => {
    expect(filterEntities(registry, { ...NO_FILTERS, type: 'skill' }).map((x) => x.id)).toEqual([
      '3',
    ]);
    expect(filterEntities(registry, { ...NO_FILTERS, status: 'pending' }).map((x) => x.id)).toEqual(
      ['2'],
    );
    expect(filterEntities(registry, { query: 'amy', type: 'skill', status: 'all' })).toEqual([]);
  });
});

describe('merge picker', () => {
  it('excludes the entity being merged away', () => {
    expect(mergeTargets(registry, '1', '').map((x) => x.id)).toEqual(['2', '3']);
    expect(mergeTargets(registry, '1', '시로네')).toEqual([]);
  });
});

describe('helpers', () => {
  it('counts pending entities', () => {
    expect(countPending(registry)).toBe(1);
  });

  it('moves the selection inside the bounds', () => {
    expect(moveSelection(-1, 'ArrowDown', 3)).toBe(0);
    expect(moveSelection(0, 'ArrowUp', 3)).toBe(0);
    expect(moveSelection(2, 'ArrowDown', 3)).toBe(2);
    expect(moveSelection(1, 'ArrowDown', 3)).toBe(2);
    expect(moveSelection(1, 'Home', 3)).toBe(0);
    expect(moveSelection(0, 'End', 3)).toBe(2);
    expect(moveSelection(1, 'a', 3)).toBe(1);
    expect(moveSelection(0, 'ArrowDown', 0)).toBe(-1);
  });
});

describe('parseOverride', () => {
  it('accepts a batch inside the plan and trims the name', () => {
    expect(parseOverride(' 3 ', ' Sirone ', 52)).toEqual({
      ok: true,
      fromBatch: 3,
      nameEs: 'Sirone',
    });
  });

  it('rejects bad batches and empty names with a message', () => {
    expect(parseOverride('x', 'A', 5)).toEqual({
      ok: false,
      message: 'El lote debe ser un número entero.',
    });
    expect(parseOverride('0', 'A', 5)).toEqual({
      ok: false,
      message: 'El lote debe estar entre 1 y 5.',
    });
    expect(parseOverride('6', 'A', 5)).toEqual({
      ok: false,
      message: 'El lote debe estar entre 1 y 5.',
    });
    expect(parseOverride('2', '  ', 5)).toEqual({
      ok: false,
      message: 'El nombre no puede estar vacío.',
    });
  });
});
