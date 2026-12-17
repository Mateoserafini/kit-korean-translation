import { describe, expect, it } from 'vitest';
import type { TranslationChapterInfo, TranslationRunnerState } from '../../../../preload/api';
import {
  batchSummaries,
  chapterState,
  countScope,
  progressOf,
  rangeLabel,
  resolveScope,
  skipSummary,
  startBlocker,
  stateLabel,
} from './translation-logic';

const chapters: TranslationChapterInfo[] = [
  { number: 1, batchId: 1, batchClosed: true, translatedFile: 'T - A (1) - Cap 0001.txt' },
  { number: 2, batchId: 1, batchClosed: true },
  { number: 3, batchId: 1, batchClosed: true },
  { number: 4, batchId: 2, batchClosed: false },
  { number: 5, batchId: 2, batchClosed: false },
];

const idle: TranslationRunnerState = {
  running: false,
  paused: false,
  current: null,
  queue: [],
  done: [],
  failed: [],
};

describe('resolveScope', () => {
  it('resolves a single chapter that exists', () => {
    expect(resolveScope({ mode: 'chapter', chapter: ' 2 ' }, chapters)).toEqual({
      ok: true,
      numbers: [2],
    });
  });

  it('rejects empty, non numeric and out of bounds chapters', () => {
    expect(resolveScope({ mode: 'chapter', chapter: '' }, chapters)).toEqual({
      ok: false,
      message: 'Escribe un número de capítulo.',
    });
    expect(resolveScope({ mode: 'chapter', chapter: '2.5' }, chapters)).toEqual({
      ok: false,
      message: 'Debe ser un número entero.',
    });
    expect(resolveScope({ mode: 'chapter', chapter: '9' }, chapters)).toEqual({
      ok: false,
      message: 'Debe estar entre 1 y 5.',
    });
  });

  it('resolves a range in order and validates both ends', () => {
    expect(resolveScope({ mode: 'range', from: '2', to: '4' }, chapters)).toEqual({
      ok: true,
      numbers: [2, 3, 4],
    });
    expect(resolveScope({ mode: 'range', from: '4', to: '2' }, chapters)).toEqual({
      ok: false,
      message: 'El capítulo inicial no puede ser mayor que el final.',
    });
    expect(resolveScope({ mode: 'range', from: '0', to: '2' }, chapters)).toEqual({
      ok: false,
      message: 'Desde: debe estar entre 1 y 5.',
    });
    expect(resolveScope({ mode: 'range', from: '1', to: '' }, chapters)).toEqual({
      ok: false,
      message: 'Hasta: escribe un número de capítulo.',
    });
  });

  it('resolves a closed batch and refuses open or missing ones', () => {
    expect(resolveScope({ mode: 'batch', batchId: 1 }, chapters)).toEqual({
      ok: true,
      numbers: [1, 2, 3],
    });
    expect(resolveScope({ mode: 'batch', batchId: 2 }, chapters)).toEqual({
      ok: false,
      message: 'El lote 2 sigue abierto.',
    });
    expect(resolveScope({ mode: 'batch', batchId: null }, chapters)).toEqual({
      ok: false,
      message: 'Elige un lote cerrado.',
    });
  });

  it('reports a novel without chapters', () => {
    expect(resolveScope({ mode: 'chapter', chapter: '1' }, [])).toEqual({
      ok: false,
      message: 'La novela no tiene capítulos.',
    });
  });
});

describe('countScope', () => {
  it('splits translatable, open batch, already translated and queued', () => {
    const runner = { ...idle, queue: [3] };
    expect(countScope([1, 2, 3, 4, 5], chapters, runner)).toEqual({
      translatable: 1,
      batchOpen: 2,
      alreadyTranslated: 1,
      alreadyQueued: 1,
    });
  });
});

describe('chapterState', () => {
  const [done, pending, , open] = chapters as [
    TranslationChapterInfo,
    TranslationChapterInfo,
    TranslationChapterInfo,
    TranslationChapterInfo,
  ];

  it('maps each chapter to one state', () => {
    expect(chapterState(done, idle)).toEqual({ kind: 'translated', file: done.translatedFile });
    expect(chapterState(pending, idle)).toEqual({ kind: 'pending' });
    expect(chapterState(open, idle)).toEqual({ kind: 'open' });
    expect(chapterState(pending, { ...idle, current: 2 })).toEqual({ kind: 'translating' });
    expect(chapterState(pending, { ...idle, queue: [2] })).toEqual({ kind: 'queued' });
    expect(chapterState(pending, { ...idle, failed: [{ chapter: 2, error: 'boom' }] })).toEqual({
      kind: 'failed',
      error: 'boom',
    });
  });

  it('prefers a saved translation over an old failure', () => {
    const runner = { ...idle, failed: [{ chapter: 1, error: 'old' }] };
    expect(chapterState(done, runner).kind).toBe('translated');
  });

  it('labels every state', () => {
    expect(stateLabel({ kind: 'translated', file: 'x.txt' })).toBe('x.txt');
    expect(stateLabel({ kind: 'pending' })).toBe('Pendiente');
    expect(stateLabel({ kind: 'open' })).toBe('Lote abierto');
    expect(stateLabel({ kind: 'translating' })).toBe('Traduciendo…');
    expect(stateLabel({ kind: 'queued' })).toBe('En cola');
    expect(stateLabel({ kind: 'failed', error: 'boom' })).toBe('Falló: boom');
  });
});

describe('progressOf', () => {
  it('counts finished over everything of the run', () => {
    expect(progressOf(idle)).toEqual({ finished: 0, total: 0, percent: 0 });
    const runner = {
      ...idle,
      running: true,
      current: 4,
      queue: [5],
      done: [1, 2],
      failed: [{ chapter: 3, error: 'x' }],
    };
    expect(progressOf(runner)).toEqual({ finished: 3, total: 5, percent: 60 });
  });
});

describe('batchSummaries', () => {
  it('groups chapters by batch with range and translated count', () => {
    expect(batchSummaries(chapters)).toEqual([
      { batchId: 1, fromChapter: 1, toChapter: 3, closed: true, total: 3, translated: 1 },
      { batchId: 2, fromChapter: 4, toChapter: 5, closed: false, total: 2, translated: 0 },
    ]);
  });
});

describe('labels and blockers', () => {
  it('writes ranges without a dash', () => {
    expect(rangeLabel(5, 9)).toBe('caps. 5 a 9');
    expect(rangeLabel(5, 5)).toBe('cap. 5');
  });

  it('summarizes skipped reasons returned by the engine', () => {
    expect(
      skipSummary([
        { chapter: 1, reason: 'already-translated' },
        { chapter: 4, reason: 'batch-open' },
        { chapter: 5, reason: 'batch-open' },
        { chapter: 9, reason: 'unknown-chapter' },
        { chapter: 3, reason: 'already-queued' },
      ]),
    ).toEqual(['1 ya traducido', '2 de lote abierto', '1 ya en cola', '1 inexistente']);
    expect(skipSummary([])).toEqual([]);
  });

  it('blocks the start without a title or without translatable chapters', () => {
    expect(startBlocker('  ', 3)).toBe(
      'Falta el título en español: escríbelo para poder nombrar los archivos.',
    );
    expect(startBlocker('Shirone', 0)).toBe('No hay capítulos para traducir en este alcance.');
    expect(startBlocker('Shirone', 2)).toBeNull();
  });
});
