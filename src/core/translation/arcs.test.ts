import { describe, expect, it } from 'vitest';
import { ArcTitles, inferSpanishTitle, seedArcTitles } from './arcs';

describe('ArcTitles', () => {
  it('requires version 1 and string values', () => {
    expect(ArcTitles.safeParse({ version: 1, arcs: { 가: 'A' } }).success).toBe(true);
    expect(ArcTitles.safeParse({ version: 2, arcs: {} }).success).toBe(false);
    expect(ArcTitles.safeParse({ version: 1, arcs: { 가: 3 } }).success).toBe(false);
  });
});

describe('seedArcTitles', () => {
  const ko = [
    'Chapter - 1 - 마법을 만나다 (1) 4.txt',
    'Chapter - 2 - 마법을 만나다 (2) 4.txt',
    'Chapter - 3 - 새 시작(1).txt',
    'Chapter - 4 - 새 시작(2).txt',
  ];
  it('maps arcKo to arcEs through the chapter number', () => {
    const es = [
      'T - Conocer la magia (1) - Cap 0001.txt',
      'T - Conocer la magia (2) - Cap 0002.txt',
      'T - Nuevo comienzo (1) - Cap 0003.txt',
    ];
    expect(seedArcTitles(ko, es)).toEqual({
      arcs: { '마법을 만나다': 'Conocer la magia', '새 시작': 'Nuevo comienzo' },
      conflicts: [],
    });
  });
  it('first seen wins and conflicts are reported', () => {
    const es = ['T - Uno (1) - Cap 0001.txt', 'T - Otro (2) - Cap 0002.txt'];
    const out = seedArcTitles(ko, es);
    expect(out.arcs).toEqual({ '마법을 만나다': 'Uno' });
    expect(out.conflicts).toEqual([
      { arcKo: '마법을 만나다', kept: 'Uno', other: 'Otro', chapter: 2 },
    ]);
  });
  it('ignores chapters without a counterpart or with unparsable names', () => {
    expect(seedArcTitles([...ko, 'junk.txt'], ['junk.txt'])).toEqual({ arcs: {}, conflicts: [] });
  });
});

describe('inferSpanishTitle', () => {
  it('returns the most common title', () => {
    expect(
      inferSpanishTitle([
        'A - Arco (1) - Cap 0001.txt',
        'B - Arco (1) - Cap 0002.txt',
        'B - Arco (2) - Cap 0003.txt',
        'nope.txt',
      ]),
    ).toBe('B');
  });
  it('breaks ties by first appearance and returns null with no match', () => {
    expect(inferSpanishTitle(['A - X - Cap 0001.txt', 'B - X - Cap 0002.txt'])).toBe('A');
    expect(inferSpanishTitle(['nope.txt'])).toBeNull();
    expect(inferSpanishTitle([])).toBeNull();
  });
});
