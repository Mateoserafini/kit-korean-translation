import type {
  TranslationChapterInfo,
  TranslationRunnerState,
  TranslationSkipReason,
} from '../../../../preload/api';
import { costLine, formatTokens, formatUsd, modelLine } from '../bucle/bucle-logic';

export { costLine, formatTokens, formatUsd, modelLine };

export type ScopeInput =
  | { mode: 'chapter'; chapter: string }
  | { mode: 'range'; from: string; to: string }
  | { mode: 'batch'; batchId: number | null };

export type ScopeResolution = { ok: true; numbers: number[] } | { ok: false; message: string };

type Parsed = { ok: true; value: number } | { ok: false; message: string };

function parseNumber(raw: string, bounds: { min: number; max: number }): Parsed {
  const text = raw.trim();
  if (text === '') return { ok: false, message: 'Escribe un número de capítulo.' };
  if (!/^\d+$/.test(text)) return { ok: false, message: 'Debe ser un número entero.' };
  const value = Number(text);
  if (value < bounds.min || value > bounds.max) {
    return { ok: false, message: `Debe estar entre ${bounds.min} y ${bounds.max}.` };
  }
  return { ok: true, value };
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Chapter numbers the chosen scope covers, or why the form is not valid yet. */
export function resolveScope(
  input: ScopeInput,
  chapters: readonly TranslationChapterInfo[],
): ScopeResolution {
  if (chapters.length === 0) return { ok: false, message: 'La novela no tiene capítulos.' };
  const numbers = chapters.map((c) => c.number).sort((a, b) => a - b);
  const bounds = { min: numbers[0]!, max: numbers[numbers.length - 1]! };

  if (input.mode === 'batch') {
    if (input.batchId === null) return { ok: false, message: 'Elige un lote cerrado.' };
    const inBatch = chapters.filter((c) => c.batchId === input.batchId);
    if (inBatch.length === 0) return { ok: false, message: `El lote ${input.batchId} no existe.` };
    if (inBatch.some((c) => !c.batchClosed)) {
      return { ok: false, message: `El lote ${input.batchId} sigue abierto.` };
    }
    return { ok: true, numbers: inBatch.map((c) => c.number).sort((a, b) => a - b) };
  }

  if (input.mode === 'chapter') {
    const parsed = parseNumber(input.chapter, bounds);
    if (!parsed.ok) return parsed;
    if (!numbers.includes(parsed.value)) {
      return { ok: false, message: `El capítulo ${parsed.value} no existe.` };
    }
    return { ok: true, numbers: [parsed.value] };
  }

  const from = parseNumber(input.from, bounds);
  if (!from.ok) return { ok: false, message: `Desde: ${lowerFirst(from.message)}` };
  const to = parseNumber(input.to, bounds);
  if (!to.ok) return { ok: false, message: `Hasta: ${lowerFirst(to.message)}` };
  if (from.value > to.value) {
    return { ok: false, message: 'El capítulo inicial no puede ser mayor que el final.' };
  }
  return { ok: true, numbers: numbers.filter((n) => n >= from.value && n <= to.value) };
}

export interface ScopeCounts {
  translatable: number;
  batchOpen: number;
  alreadyTranslated: number;
  alreadyQueued: number;
}

/** How many chapters of the scope will be translated and why the rest is skipped. */
export function countScope(
  numbers: readonly number[],
  chapters: readonly TranslationChapterInfo[],
  runner: TranslationRunnerState,
): ScopeCounts {
  const byNumber = new Map(chapters.map((c) => [c.number, c]));
  const counts: ScopeCounts = {
    translatable: 0,
    batchOpen: 0,
    alreadyTranslated: 0,
    alreadyQueued: 0,
  };
  for (const n of numbers) {
    const info = byNumber.get(n);
    if (!info) continue;
    if (!info.batchClosed) counts.batchOpen++;
    else if (info.translatedFile !== undefined) counts.alreadyTranslated++;
    else if (runner.current === n || runner.queue.includes(n)) counts.alreadyQueued++;
    else counts.translatable++;
  }
  return counts;
}

export type ChapterState =
  | { kind: 'translated'; file: string }
  | { kind: 'translating' }
  | { kind: 'queued' }
  | { kind: 'failed'; error: string }
  | { kind: 'open' }
  | { kind: 'pending' };

export function chapterState(
  info: TranslationChapterInfo,
  runner: TranslationRunnerState,
): ChapterState {
  if (runner.current === info.number) return { kind: 'translating' };
  if (runner.queue.includes(info.number)) return { kind: 'queued' };
  if (info.translatedFile !== undefined) return { kind: 'translated', file: info.translatedFile };
  const failure = runner.failed.find((f) => f.chapter === info.number);
  if (failure) return { kind: 'failed', error: failure.error };
  if (!info.batchClosed) return { kind: 'open' };
  return { kind: 'pending' };
}

export function stateLabel(state: ChapterState): string {
  switch (state.kind) {
    case 'translated':
      return state.file;
    case 'translating':
      return 'Traduciendo…';
    case 'queued':
      return 'En cola';
    case 'failed':
      return `Falló: ${state.error}`;
    case 'open':
      return 'Lote abierto';
    case 'pending':
      return 'Pendiente';
  }
}

/** Status utility class per state (tokens from the design system). */
export const STATE_CLASS: Record<ChapterState['kind'], string> = {
  translated: 'text-status-match',
  translating: 'text-status-new',
  queued: 'text-status-new',
  failed: 'text-destructive',
  open: 'text-muted-foreground',
  pending: 'text-foreground',
};

export function progressOf(runner: TranslationRunnerState): {
  finished: number;
  total: number;
  percent: number;
} {
  const finished = runner.done.length + runner.failed.length;
  const total = finished + runner.queue.length + (runner.current === null ? 0 : 1);
  return { finished, total, percent: total === 0 ? 0 : Math.round((finished / total) * 100) };
}

export interface BatchSummary {
  batchId: number;
  fromChapter: number;
  toChapter: number;
  closed: boolean;
  total: number;
  translated: number;
}

export function batchSummaries(chapters: readonly TranslationChapterInfo[]): BatchSummary[] {
  const byBatch = new Map<number, BatchSummary>();
  for (const c of chapters) {
    const current = byBatch.get(c.batchId);
    if (!current) {
      byBatch.set(c.batchId, {
        batchId: c.batchId,
        fromChapter: c.number,
        toChapter: c.number,
        closed: c.batchClosed,
        total: 1,
        translated: c.translatedFile !== undefined ? 1 : 0,
      });
    } else {
      current.fromChapter = Math.min(current.fromChapter, c.number);
      current.toChapter = Math.max(current.toChapter, c.number);
      current.total++;
      if (c.translatedFile !== undefined) current.translated++;
    }
  }
  return [...byBatch.values()].sort((a, b) => a.batchId - b.batchId);
}

/** "caps. 5 a 9" (no dash, decisiones.md). */
export const rangeLabel = (from: number, to: number): string =>
  from === to ? `cap. ${from}` : `caps. ${from} a ${to}`;

const SKIP_TEXT: Record<TranslationSkipReason, [string, string]> = {
  'already-translated': ['ya traducido', 'ya traducidos'],
  'batch-open': ['de lote abierto', 'de lote abierto'],
  'already-queued': ['ya en cola', 'ya en cola'],
  'unknown-chapter': ['inexistente', 'inexistentes'],
};
const SKIP_ORDER: TranslationSkipReason[] = [
  'already-translated',
  'batch-open',
  'already-queued',
  'unknown-chapter',
];

/** One phrase per skip reason returned by `translation.start`, e.g. "2 de lote abierto". */
export function skipSummary(
  skipped: readonly { chapter: number; reason: TranslationSkipReason }[],
): string[] {
  return SKIP_ORDER.flatMap((reason) => {
    const n = skipped.filter((s) => s.reason === reason).length;
    return n === 0 ? [] : [`${n} ${SKIP_TEXT[reason][n === 1 ? 0 : 1]}`];
  });
}

export function startBlocker(title: string, translatable: number): string | null {
  if (title.trim() === '') {
    return 'Falta el título en español: escríbelo para poder nombrar los archivos.';
  }
  if (translatable === 0) return 'No hay capítulos para traducir en este alcance.';
  return null;
}
