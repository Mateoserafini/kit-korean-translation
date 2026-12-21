import type {
  Candidate,
  CandidateEdits,
  Classification,
  Entity,
  EntityStatus,
  EntityType,
  TranslationType,
} from '@core/index';
import type { ReviewStatus } from '../../../../preload/api';

// ---- shortcuts ----------------------------------------------------------

export type ShortcutAction =
  | 'approve'
  | 'edit'
  | 'merge'
  | 'discard'
  | 'next'
  | 'select-next'
  | 'select-previous'
  | 'leave-field';

export interface ShortcutInput {
  key: string;
  /** Physical key, used when a Hangul IME changes `key` (e.g. `KeyA`). */
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** The event target is a field where the user is typing. */
  editable: boolean;
}

const LETTER_ACTIONS: Record<string, ShortcutAction> = {
  a: 'approve',
  e: 'edit',
  m: 'merge',
  d: 'discard',
};

/** Maps a key press to a Bucle action; null when it is not ours or the user is typing. */
export function shortcutFor(input: ShortcutInput): ShortcutAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  if (input.editable) return input.key === 'Escape' ? 'leave-field' : null;
  switch (input.key) {
    case 'ArrowRight':
      return 'next';
    case 'ArrowDown':
      return 'select-next';
    case 'ArrowUp':
      return 'select-previous';
  }
  const letter = /^[a-z]$/i.test(input.key)
    ? input.key.toLowerCase()
    : input.code.startsWith('Key')
      ? input.code.slice(3).toLowerCase()
      : '';
  return LETTER_ACTIONS[letter] ?? null;
}

export function isEditableTarget(tagName: string | undefined, isContentEditable: boolean): boolean {
  if (isContentEditable) return true;
  const tag = tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

// ---- selection ----------------------------------------------------------

/** Moves the selection by `delta`, clamped to the list; selects the first when nothing is selected. */
export function moveSelection(
  ids: readonly string[],
  selectedId: string | null,
  delta: number,
): string | null {
  if (ids.length === 0) return null;
  const index = selectedId === null ? -1 : ids.indexOf(selectedId);
  if (index < 0) return ids[0] ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, index + delta))] ?? null;
}

/**
 * Keeps the selection valid after the candidate list changed. A removed candidate hands the
 * selection to the one that took its place (or the previous one at the end); a new chunk selects the first.
 */
export function reconcileSelection(
  previousIds: readonly string[],
  nextIds: readonly string[],
  selectedId: string | null,
): string | null {
  if (nextIds.length === 0) return null;
  if (selectedId !== null && nextIds.includes(selectedId)) return selectedId;
  const index = selectedId === null ? -1 : previousIds.indexOf(selectedId);
  const sameChunk = previousIds.some((id) => nextIds.includes(id));
  if (index < 0 || !sameChunk) return nextIds[0] ?? null;
  return nextIds[Math.min(index, nextIds.length - 1)] ?? null;
}

// ---- formatting ---------------------------------------------------------

const usd = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export const formatUsd = (value: number): string => `USD ${usd.format(value)}`;
export const formatTokens = (value: number): string => integer.format(value);

/** Cost of a set of runs; runs of models without a known price are counted, never shown as USD 0. */
export function costLine(totals: { costUsd: number; unpricedRuns: number }): string {
  const { costUsd, unpricedRuns } = totals;
  if (unpricedRuns === 0) return formatUsd(costUsd);
  const runs = `${unpricedRuns} ${unpricedRuns === 1 ? 'llamada' : 'llamadas'} sin precio`;
  return costUsd === 0 ? `sin estimar (${runs})` : `${formatUsd(costUsd)} + ${runs}`;
}

/** Model of the last run for the footer; null before any run. */
export const modelLine = (model: string | null | undefined): string | null =>
  model ? `Modelo: ${model}` : null;

export function chunkSummary(status: ReviewStatus): string {
  const { state, chunk } = status;
  if (!state) return '';
  const base = `Lote ${state.batchId}, tramo ${state.chunkId} de ${status.chunksInBatch}`;
  return chunk ? `${base} (caps. ${chunk.fromChapter} a ${chunk.toChapter})` : base;
}

export function reviewedSummary(status: ReviewStatus): string {
  const reviewed = status.state?.reviewedCount ?? 0;
  return `Candidatos revisados: ${reviewed} de ${reviewed + status.pendingCount}`;
}

/** Percent of the batch done: finished chunks plus the reviewed share of the current one. */
export function batchProgressPercent(status: ReviewStatus): number {
  const { state, chunksInBatch } = status;
  if (!state || chunksInBatch <= 0) return 0;
  const reviewed = state.reviewedCount;
  const total = reviewed + status.pendingCount;
  const within = total > 0 ? reviewed / total : 0;
  const percent = ((state.chunkId - 1 + within) / chunksInBatch) * 100;
  return Math.round(Math.min(100, Math.max(0, percent)));
}

const CLASSIFICATION_LABELS: Record<Classification, string> = {
  new: 'nuevo',
  match: 'coincidencia',
  'possible-duplicate': 'posible duplicado',
};
export const classificationLabel = (value: Classification): string => CLASSIFICATION_LABELS[value];

const TYPE_LABELS: Record<EntityType, string> = {
  character: 'personaje',
  skill: 'habilidad',
  place: 'lugar',
  term: 'término',
};
export const typeLabel = (value: EntityType): string => TYPE_LABELS[value];

const TRANSLATION_LABELS: Record<TranslationType, string> = {
  english: 'inglés',
  spanish: 'español',
};
export const translationTypeLabel = (value: TranslationType): string => TRANSLATION_LABELS[value];

const ENTITY_STATUS_LABELS: Record<EntityStatus, string> = {
  pending: 'pendiente',
  approved: 'aprobada',
  locked: 'bloqueada',
};
export const entityStatusLabel = (value: EntityStatus): string => ENTITY_STATUS_LABELS[value];

// ---- editor draft -------------------------------------------------------

export interface Draft {
  nameEs: string;
  fullNameEs: string;
  type: EntityType;
  translationType: TranslationType;
  role: string;
  description: string;
}

export function draftFromCandidate(candidate: Candidate): Draft {
  return {
    nameEs: candidate.nameEs,
    fullNameEs: candidate.fullNameEs ?? '',
    type: candidate.type,
    translationType: candidate.translationType ?? 'english',
    role: candidate.role,
    description: candidate.description,
  };
}

/** Only the fields the reviewer changed; undefined when none. Empty names are never sent. */
export function buildEdits(candidate: Candidate, draft: Draft): CandidateEdits | undefined {
  const edits: CandidateEdits = {};
  const nameEs = draft.nameEs.trim();
  if (nameEs !== '' && nameEs !== candidate.nameEs) edits.nameEs = nameEs;
  const fullNameEs = draft.fullNameEs.trim();
  if (fullNameEs !== '' && fullNameEs !== (candidate.fullNameEs ?? ''))
    edits.fullNameEs = fullNameEs;
  if (draft.type !== candidate.type) edits.type = draft.type;
  if (
    draft.type === 'skill' &&
    draft.translationType !== (candidate.translationType ?? 'english')
  ) {
    edits.translationType = draft.translationType;
  }
  if (draft.role !== candidate.role) edits.role = draft.role;
  if (draft.description !== candidate.description) edits.description = draft.description;
  return Object.keys(edits).length > 0 ? edits : undefined;
}

// ---- entity search (merge picker) ---------------------------------------

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
}

/** Entities whose hangul, variants or Spanish name contain the query; the first ones when it is empty. */
export function searchEntities(entities: readonly Entity[], query: string, limit = 20): Entity[] {
  const needle = fold(query.trim());
  const found =
    needle === ''
      ? entities
      : entities.filter((e) =>
          [e.hangul, ...e.hangulVariants, e.nameEs].some((text) => fold(text).includes(needle)),
        );
  return found.slice(0, limit);
}
