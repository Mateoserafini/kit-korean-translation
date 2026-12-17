import { describe, expect, it } from 'vitest';
import type { BatchSnapshot, EntityRegistry } from '../schemas';
import { glossaryForChapter, pickStyleExamples, tailOf } from './examples';

const ex = (chapter: number, text = `[${chapter}] Arco (1)\n\nCuerpo ${chapter}.`) => ({
  chapter,
  text,
});

describe('pickStyleExamples', () => {
  const existing = [ex(1), ex(2), ex(3), ex(10), ex(11)];
  it('takes the nearest previous chapters, body only', () => {
    expect(pickStyleExamples(existing, 4)).toEqual(['Cuerpo 2.', 'Cuerpo 3.']);
  });
  it('falls back to the nearest next chapters when there is no previous one', () => {
    expect(pickStyleExamples(existing, 0)).toEqual(['Cuerpo 1.', 'Cuerpo 2.']);
  });
  it('tops up with next chapters when there are fewer previous than max', () => {
    expect(pickStyleExamples(existing, 2)).toEqual(['Cuerpo 1.', 'Cuerpo 3.']);
  });
  it('never uses the chapter itself and honors max', () => {
    expect(pickStyleExamples(existing, 3, { max: 1 })).toEqual(['Cuerpo 2.']);
    expect(pickStyleExamples([ex(5)], 5)).toEqual([]);
  });
  it('cuts the excerpt from the start at a line boundary within maxChars', () => {
    const text = `[9] Arco\n\n${'a'.repeat(10)}\n\n${'b'.repeat(10)}\n\n${'c'.repeat(10)}`;
    expect(pickStyleExamples([ex(9, text)], 10, { maxChars: 25 })).toEqual([
      `${'a'.repeat(10)}\n\n${'b'.repeat(10)}`,
    ]);
    expect(pickStyleExamples([ex(9, 'x'.repeat(50))], 10, { maxChars: 20 })).toEqual([
      'x'.repeat(20),
    ]);
  });
  it('keeps a text without header untouched', () => {
    expect(pickStyleExamples([ex(1, 'Sin encabezado.')], 2)).toEqual(['Sin encabezado.']);
  });
});

describe('tailOf', () => {
  it('returns the last non-empty lines', () => {
    const text = Array.from({ length: 40 }, (_, i) => `l${i + 1}\n`).join('\n');
    const tail = tailOf(text, 3);
    expect(tail).toBe('l38\nl39\nl40');
    expect(tailOf(text).split('\n')).toHaveLength(25);
    expect(tailOf('a\n\nb')).toBe('a\nb');
  });
});

describe('glossaryForChapter', () => {
  const registry: EntityRegistry = {
    version: 1,
    entities: [
      {
        id: 'e1',
        type: 'character',
        hangul: '시로네',
        hangulVariants: ['시로네 에이미'],
        nameEs: 'Shirone',
        nameOverrides: [{ fromBatch: 1, nameEs: 'Shirone Arrow' }],
        fullNameEs: 'Shirone Amy',
        firstSeenChapter: 1,
        chaptersSeen: [1],
        status: 'approved',
      },
      {
        id: 'e2',
        type: 'skill',
        hangul: '블링크',
        hangulVariants: [],
        nameEs: 'Blink',
        nameOverrides: [],
        firstSeenChapter: 2,
        chaptersSeen: [2],
        status: 'approved',
      },
    ],
  };
  const batches: BatchSnapshot[] = [
    {
      batchId: 1,
      fromChapter: 1,
      toChapter: 25,
      status: 'closed',
      summary: 's',
      entries: [{ entityId: 'e1', role: 'protagonista', description: 'd', state: 'vivo' }],
      newEntityIds: ['e1'],
    },
  ];
  it('formats one compact line per entry using the batch names', () => {
    expect(glossaryForChapter(registry, batches, 1)).toBe(
      '시로네 / 시로네 에이미 → Shirone Arrow (completo: Shirone Amy) | personaje | protagonista\n' +
        '블링크 → Blink | habilidad',
    );
  });
});
