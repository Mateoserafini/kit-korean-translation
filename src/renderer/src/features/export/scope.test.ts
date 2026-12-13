import { describe, expect, it } from 'vitest';
import type { Glossary } from '@core/index';
import { parseChapterInput, summarizeGlossary, toScope } from './scope';

const bounds = { min: 1, max: 1277 };

describe('parseChapterInput', () => {
  it('accepts integers inside the bounds, edges included', () => {
    expect(parseChapterInput(' 250 ', bounds)).toEqual({ ok: true, chapter: 250 });
    expect(parseChapterInput('1', bounds)).toEqual({ ok: true, chapter: 1 });
    expect(parseChapterInput('1277', bounds)).toEqual({ ok: true, chapter: 1277 });
  });

  it('rejects empty, non-integer and out-of-range input with a message', () => {
    expect(parseChapterInput('', bounds)).toEqual({
      ok: false,
      message: 'Escribe un número de capítulo.',
    });
    for (const raw of ['abc', '1.5', '-3', '1e3']) {
      expect(parseChapterInput(raw, bounds)).toEqual({
        ok: false,
        message: 'Debe ser un número entero.',
      });
    }
    for (const raw of ['0', '1278']) {
      expect(parseChapterInput(raw, bounds)).toEqual({
        ok: false,
        message: 'Debe estar entre 1 y 1277.',
      });
    }
  });
});

describe('toScope', () => {
  it('builds a batch or chapter scope, and null while incomplete', () => {
    const ok = parseChapterInput('30', bounds);
    const bad = parseChapterInput('x', bounds);
    expect(toScope('batch', 2, bad)).toEqual({ kind: 'batch', batchId: 2 });
    expect(toScope('batch', null, ok)).toBeNull();
    expect(toScope('untilChapter', null, ok)).toEqual({ kind: 'untilChapter', chapter: 30 });
    expect(toScope('untilChapter', 2, bad)).toBeNull();
  });
});

describe('summarizeGlossary', () => {
  it('counts entries per type in export order and passes warnings through', () => {
    const entry = (type: 'character' | 'skill' | 'term') => ({
      type,
      hangul: 'x',
      hangulVariants: [],
      nameEs: 'x',
      role: '',
      description: '',
      firstSeenChapter: 1,
    });
    const glossary: Glossary = {
      scope: { kind: 'batch', batchId: 1 },
      toChapter: 25,
      entries: [entry('term'), entry('character'), entry('character')],
      warnings: ['aviso'],
    };
    expect(summarizeGlossary(glossary)).toEqual({
      total: 3,
      byType: [
        { type: 'character', count: 2 },
        { type: 'term', count: 1 },
      ],
      warnings: ['aviso'],
    });
  });
});
