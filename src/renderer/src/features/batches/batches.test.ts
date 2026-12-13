import { describe, expect, it } from 'vitest';
import type { BatchSnapshot } from '@core/index';
import { canConfirmClose, draftRoles, toCloseInput, updateRole } from './close';
import { buildTimeline, countStates, currentBatchId } from './timeline';

const plan = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    fromChapter: i * 25 + 1,
    toChapter: (i + 1) * 25,
  }));
const snap = (batchId: number, status: 'open' | 'closed'): BatchSnapshot => ({
  batchId,
  fromChapter: (batchId - 1) * 25 + 1,
  toChapter: batchId * 25,
  status,
  summary: 's',
  entries: [{ entityId: 'a', role: 'r', description: 'd', state: '' }],
  newEntityIds: ['a'],
});

describe('buildTimeline', () => {
  it('marks closed, open and not-started batches and counts entries', () => {
    const items = buildTimeline(plan(4), [snap(1, 'closed'), snap(2, 'open')], null);
    expect(items.map((i) => i.kind === 'batch' && i.state)).toEqual([
      'closed',
      'open',
      'pending',
      'pending',
    ]);
    expect(items[0]).toMatchObject({ entityCount: 1, newCount: 1, fromChapter: 1, toChapter: 25 });
    expect(items[2]).toMatchObject({ entityCount: 0, newCount: 0 });
  });

  it('treats the loop batch as open even before its first snapshot exists', () => {
    const items = buildTimeline(plan(2), [snap(1, 'closed')], 2);
    expect(items[1]).toMatchObject({ id: 2, state: 'open' });
  });

  it('a closed snapshot wins over the loop position', () => {
    expect(buildTimeline(plan(1), [snap(1, 'closed')], 1)[0]).toMatchObject({ state: 'closed' });
  });

  it('keeps a short run of not-started batches and collapses a long one', () => {
    const short = buildTimeline(plan(4), [snap(1, 'closed')], null);
    expect(short.every((i) => i.kind === 'batch')).toBe(true);

    const long = buildTimeline(plan(52), [snap(1, 'closed'), snap(2, 'closed')], 3);
    expect(long.map((i) => i.kind)).toEqual(['batch', 'batch', 'batch', 'batch', 'batch', 'gap']);
    expect(long[5]).toEqual({
      kind: 'gap',
      fromId: 6,
      toId: 52,
      fromChapter: 126,
      toChapter: 1300,
      count: 47,
    });
    expect(countStates(long)).toEqual({ total: 52, closed: 2 });
  });

  it('handles an empty plan', () => {
    expect(buildTimeline([], [], null)).toEqual([]);
  });
});

describe('currentBatchId', () => {
  it('is null without a state, when idle and when done', () => {
    expect(currentBatchId(null)).toBeNull();
    expect(currentBatchId({ batchId: 3 })).toBeNull();
    expect(currentBatchId({ batchId: 3, phase: 'idle' })).toBeNull();
    expect(currentBatchId({ batchId: 3, phase: 'done' })).toBeNull();
    expect(currentBatchId({ batchId: 3, phase: 'awaiting-close' })).toBe(3);
    expect(currentBatchId({ batchId: 3, phase: 'reviewing' })).toBe(3);
  });
});

describe('close batch drafts', () => {
  it('copies the roles, edits one and builds the close input', () => {
    const s = snap(1, 'open');
    const drafts = draftRoles(s);
    const edited = updateRole(drafts, 'a', { role: 'Nuevo' });
    expect(drafts[0]!.role).toBe('r');
    expect(toCloseInput('  Resumen  ', edited)).toEqual({
      summary: 'Resumen',
      roles: [{ entityId: 'a', role: 'Nuevo', description: 'd' }],
    });
  });

  it('does not allow confirming with an empty summary', () => {
    expect(canConfirmClose('   ')).toBe(false);
    expect(canConfirmClose('algo')).toBe(true);
  });
});
