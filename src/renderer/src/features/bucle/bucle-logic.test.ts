import { describe, expect, it } from 'vitest';
import type { Candidate, Entity } from '@core/index';
import type { ReviewStatus } from '../../../../preload/api';
import {
  batchProgressPercent,
  buildEdits,
  chunkSummary,
  classificationLabel,
  draftFromCandidate,
  formatTokens,
  costLine,
  formatUsd,
  modelLine,
  isEditableTarget,
  moveSelection,
  reconcileSelection,
  reviewedSummary,
  searchEntities,
  shortcutFor,
  typeLabel,
} from './bucle-logic';

const key = (k: string, extra: Partial<Parameters<typeof shortcutFor>[0]> = {}) =>
  shortcutFor({
    key: k,
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    editable: false,
    ...extra,
  });

function candidate(over: Partial<Candidate> = {}): Candidate {
  return {
    id: 'c1',
    hangul: '라이안',
    nameEs: 'Raian',
    type: 'character',
    role: 'Espadachín',
    description: 'Desafía a Shirone',
    quotes: [{ chapter: 57, text: '라이안은 섰다.' }],
    classification: 'new',
    ...over,
  };
}

function entity(over: Partial<Entity> = {}): Entity {
  return {
    id: 'e1',
    type: 'character',
    hangul: '리안',
    hangulVariants: [],
    nameEs: 'Rian',
    nameOverrides: [],
    firstSeenChapter: 21,
    chaptersSeen: [21, 22],
    status: 'approved',
    ...over,
  };
}

function status(over: Partial<ReviewStatus> = {}): ReviewStatus {
  const zero = { inputTokens: 0, outputTokens: 0, costUsd: 0, unpricedRuns: 0 };
  return {
    state: {
      batchId: 3,
      chunkId: 2,
      candidates: [],
      preExtracted: null,
      phase: 'reviewing',
      reviewedCount: 0,
    },
    paused: false,
    chunk: { fromChapter: 56, toChapter: 60 },
    batchCount: 10,
    chunksInBatch: 5,
    pendingCount: 0,
    preExtracting: false,
    totals: { chunk: zero, total: zero },
    ...over,
  };
}

describe('shortcutFor', () => {
  it('maps the spec shortcuts, ignoring case', () => {
    expect(key('a')).toBe('approve');
    expect(key('A')).toBe('approve');
    expect(key('e')).toBe('edit');
    expect(key('m')).toBe('merge');
    expect(key('d')).toBe('discard');
    expect(key('ArrowRight')).toBe('next');
    expect(key('ArrowDown')).toBe('select-next');
    expect(key('ArrowUp')).toBe('select-previous');
  });

  it('falls back to the physical key when a Hangul IME changes the character', () => {
    expect(key('ㅁ', { code: 'KeyA' })).toBe('approve');
    expect(key('ㅇ', { code: 'KeyD' })).toBe('discard');
  });

  it('does nothing for other keys or with Ctrl, Meta or Alt', () => {
    expect(key('x')).toBeNull();
    expect(key('Enter')).toBeNull();
    expect(key('a', { ctrlKey: true })).toBeNull();
    expect(key('a', { metaKey: true })).toBeNull();
    expect(key('d', { altKey: true })).toBeNull();
  });

  it('does not fire while typing, except Escape which leaves the field', () => {
    for (const k of ['a', 'e', 'm', 'd', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      expect(key(k, { editable: true })).toBeNull();
    }
    expect(key('Escape', { editable: true })).toBe('leave-field');
    expect(key('Escape')).toBeNull();
  });
});

describe('isEditableTarget', () => {
  it('detects text fields, selects and contenteditable', () => {
    expect(isEditableTarget('INPUT', false)).toBe(true);
    expect(isEditableTarget('textarea', false)).toBe(true);
    expect(isEditableTarget('SELECT', false)).toBe(true);
    expect(isEditableTarget('DIV', true)).toBe(true);
    expect(isEditableTarget('BUTTON', false)).toBe(false);
    expect(isEditableTarget(undefined, false)).toBe(false);
  });
});

describe('selection', () => {
  it('moves by one and stays inside the list', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveSelection(ids, 'a', 1)).toBe('b');
    expect(moveSelection(ids, 'c', 1)).toBe('c');
    expect(moveSelection(ids, 'a', -1)).toBe('a');
    expect(moveSelection(ids, null, 1)).toBe('a');
    expect(moveSelection([], 'a', 1)).toBeNull();
  });

  it('keeps a still-present selection', () => {
    expect(reconcileSelection(['a', 'b', 'c'], ['a', 'b', 'c'], 'b')).toBe('b');
    expect(reconcileSelection(['a', 'b'], ['a', 'b'], 'b')).toBe('b');
  });

  it('moves to the candidate that took the place of a removed one', () => {
    expect(reconcileSelection(['a', 'b', 'c'], ['a', 'c'], 'b')).toBe('c');
  });

  it('falls back to the previous candidate when the last one is removed', () => {
    expect(reconcileSelection(['a', 'b', 'c'], ['a', 'b'], 'c')).toBe('b');
  });

  it('selects the first when nothing was selected or the chunk changed', () => {
    expect(reconcileSelection([], ['x', 'y'], null)).toBe('x');
    expect(reconcileSelection(['a', 'b'], ['x', 'y'], 'b')).toBe('x');
    expect(reconcileSelection(['a'], [], 'a')).toBeNull();
  });
});

describe('formatting', () => {
  it('formats USD with two decimals and es-AR separators', () => {
    expect(formatUsd(0.07)).toBe('USD 0,07');
    expect(formatUsd(1.836)).toBe('USD 1,84');
    expect(formatUsd(0)).toBe('USD 0,00');
    expect(formatUsd(1234.5)).toBe('USD 1.234,50');
  });

  it('formats token counts with es-AR separators', () => {
    expect(formatTokens(31420)).toBe('31.420');
    expect(formatTokens(1234567)).toBe('1.234.567');
    expect(formatTokens(0)).toBe('0');
  });

  it('describes the chunk position', () => {
    expect(chunkSummary(status())).toBe('Lote 3, tramo 2 de 5 (caps. 56 a 60)');
    expect(chunkSummary(status({ chunk: null }))).toBe('Lote 3, tramo 2 de 5');
    expect(chunkSummary(status({ state: null }))).toBe('');
  });

  it('describes reviewed candidates', () => {
    const s = status({
      pendingCount: 4,
      state: { ...status().state!, reviewedCount: 2 },
    });
    expect(reviewedSummary(s)).toBe('Candidatos revisados: 2 de 6');
  });

  it('computes batch progress from chunks and reviewed candidates', () => {
    expect(batchProgressPercent(status())).toBe(20);
    const half = status({
      pendingCount: 2,
      state: { ...status().state!, reviewedCount: 2 },
    });
    expect(batchProgressPercent(half)).toBe(30);
    expect(batchProgressPercent(status({ state: null }))).toBe(0);
    expect(batchProgressPercent(status({ chunksInBatch: 0 }))).toBe(0);
  });

  it('translates classifications and types', () => {
    expect(classificationLabel('new')).toBe('nuevo');
    expect(classificationLabel('match')).toBe('coincidencia');
    expect(classificationLabel('possible-duplicate')).toBe('posible duplicado');
    expect(typeLabel('character')).toBe('personaje');
    expect(typeLabel('skill')).toBe('habilidad');
    expect(typeLabel('place')).toBe('lugar');
    expect(typeLabel('term')).toBe('término');
  });
});

describe('costLine', () => {
  const t = (costUsd: number, unpricedRuns: number) => ({
    inputTokens: 1,
    outputTokens: 1,
    costUsd,
    unpricedRuns,
  });
  it('is the plain amount when every run has a price', () => {
    expect(costLine(t(0.85, 0))).toBe('USD 0,85');
    expect(costLine(t(0, 0))).toBe('USD 0,00');
  });
  it('adds the runs without a price to the partial amount', () => {
    expect(costLine(t(0.85, 3))).toBe('USD 0,85 + 3 llamadas sin precio');
    expect(costLine(t(0.85, 1))).toBe('USD 0,85 + 1 llamada sin precio');
  });
  it('says "sin estimar" instead of USD 0 when nothing could be priced', () => {
    expect(costLine(t(0, 2))).toBe('sin estimar (2 llamadas sin precio)');
  });
});

describe('modelLine', () => {
  it('names the model of the last run, nothing before any run', () => {
    expect(modelLine('gemini-helium')).toBe('Modelo: gemini-helium');
    expect(modelLine(null)).toBeNull();
    expect(modelLine(undefined)).toBeNull();
  });
});

describe('buildEdits', () => {
  it('returns undefined when nothing changed', () => {
    expect(buildEdits(candidate(), draftFromCandidate(candidate()))).toBeUndefined();
  });

  it('sends only the changed fields', () => {
    const c = candidate();
    const draft = { ...draftFromCandidate(c), nameEs: 'Rayan', role: 'Rival' };
    expect(buildEdits(c, draft)).toEqual({ nameEs: 'Rayan', role: 'Rival' });
  });

  it('never sends an empty name and ignores translationType for non-skills', () => {
    const c = candidate();
    const draft = {
      ...draftFromCandidate(c),
      nameEs: '  ',
      fullNameEs: '',
      translationType: 'spanish' as const,
    };
    expect(buildEdits(c, draft)).toBeUndefined();
  });

  it('sends translationType for skills', () => {
    const c = candidate({ type: 'skill', translationType: 'english' });
    const draft = { ...draftFromCandidate(c), translationType: 'spanish' as const };
    expect(buildEdits(c, draft)).toEqual({ translationType: 'spanish' });
  });

  it('sends a changed type', () => {
    const c = candidate();
    expect(buildEdits(c, { ...draftFromCandidate(c), type: 'place' })).toEqual({ type: 'place' });
  });
});

describe('searchEntities', () => {
  const list = [
    entity(),
    entity({ id: 'e2', hangul: '시로네', nameEs: 'Shirone', hangulVariants: ['시론'] }),
    entity({ id: 'e3', hangul: '에이미', nameEs: 'Amy' }),
  ];

  it('searches Spanish names, ignoring case and accents', () => {
    expect(searchEntities(list, 'shi').map((e) => e.id)).toEqual(['e2']);
    expect(searchEntities([entity({ nameEs: 'Asociación' })], 'asociacion')).toHaveLength(1);
  });

  it('searches hangul and variants', () => {
    expect(searchEntities(list, '시론').map((e) => e.id)).toEqual(['e2']);
    expect(searchEntities(list, '리안').map((e) => e.id)).toEqual(['e1']);
  });

  it('returns the first entries for an empty query, capped', () => {
    expect(searchEntities(list, '  ', 2).map((e) => e.id)).toEqual(['e1', 'e2']);
  });
});
