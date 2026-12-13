import type { BatchSnapshot, ReviewPhase } from '@core/index';

export type BatchState = 'closed' | 'open' | 'pending';

export interface PlannedBatchRange {
  id: number;
  fromChapter: number;
  toChapter: number;
}

export interface TimelineBatch {
  kind: 'batch';
  id: number;
  fromChapter: number;
  toChapter: number;
  state: BatchState;
  entityCount: number;
  newCount: number;
}

/** A collapsed run of batches that were not started. */
export interface TimelineGap {
  kind: 'gap';
  fromId: number;
  toId: number;
  fromChapter: number;
  toChapter: number;
  count: number;
}

export type TimelineItem = TimelineBatch | TimelineGap;

/** Runs of not-started batches longer than this collapse into one line… */
export const MAX_PENDING_RUN = 3;
/** …after showing this many of them. */
export const PENDING_SHOWN = 2;

/** The batch the loop is working on, from the saved review state; null when idle, done or never started. */
export function currentBatchId(
  state: { batchId: number; phase?: ReviewPhase | undefined } | null,
): number | null {
  if (!state) return null;
  return state.phase === undefined || state.phase === 'idle' || state.phase === 'done'
    ? null
    : state.batchId;
}

export function batchState(
  id: number,
  snapshot: BatchSnapshot | undefined,
  openBatchId: number | null,
): BatchState {
  if (snapshot?.status === 'closed') return 'closed';
  if (snapshot?.status === 'open' || id === openBatchId) return 'open';
  return 'pending';
}

/**
 * Timeline of every planned batch in order. Long runs of not-started batches collapse into a single gap
 * item so a 50-batch novel stays readable.
 */
export function buildTimeline(
  plan: readonly PlannedBatchRange[],
  snapshots: readonly BatchSnapshot[],
  openBatchId: number | null,
): TimelineItem[] {
  const byId = new Map(snapshots.map((s) => [s.batchId, s]));
  const batches = [...plan]
    .sort((a, b) => a.id - b.id)
    .map((p): TimelineBatch => {
      const snap = byId.get(p.id);
      return {
        kind: 'batch',
        id: p.id,
        fromChapter: p.fromChapter,
        toChapter: p.toChapter,
        state: batchState(p.id, snap, openBatchId),
        entityCount: snap?.entries.length ?? 0,
        newCount: snap?.newEntityIds.length ?? 0,
      };
    });

  const items: TimelineItem[] = [];
  for (let i = 0; i < batches.length;) {
    const b = batches[i]!;
    if (b.state !== 'pending') {
      items.push(b);
      i++;
      continue;
    }
    let end = i;
    while (end < batches.length && batches[end]!.state === 'pending') end++;
    const run = batches.slice(i, end);
    if (run.length <= MAX_PENDING_RUN) {
      items.push(...run);
    } else {
      const hidden = run.slice(PENDING_SHOWN);
      items.push(...run.slice(0, PENDING_SHOWN), {
        kind: 'gap',
        fromId: hidden[0]!.id,
        toId: hidden[hidden.length - 1]!.id,
        fromChapter: hidden[0]!.fromChapter,
        toChapter: hidden[hidden.length - 1]!.toChapter,
        count: hidden.length,
      });
    }
    i = end;
  }
  return items;
}

export function countStates(items: readonly TimelineItem[]): { total: number; closed: number } {
  let total = 0;
  let closed = 0;
  for (const item of items) {
    if (item.kind === 'gap') total += item.count;
    else {
      total++;
      if (item.state === 'closed') closed++;
    }
  }
  return { total, closed };
}

export const STATE_LABEL: Record<BatchState, string> = {
  closed: 'cerrado',
  open: 'abierto',
  pending: 'sin empezar',
};

/** Tailwind utility per state: `text-status-match` closed, `text-status-duplicate` open, muted otherwise. */
export const STATE_CLASS: Record<BatchState, string> = {
  closed: 'text-status-match',
  open: 'text-status-duplicate',
  pending: 'text-muted-foreground',
};
