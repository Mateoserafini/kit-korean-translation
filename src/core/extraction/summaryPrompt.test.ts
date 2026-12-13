import { describe, expect, it } from 'vitest';
import { registry } from './fixtures';
import { buildBatchSummaryPrompt } from './summaryPrompt';

const batch = {
  batchId: 2,
  fromChapter: 26,
  toChapter: 50,
  status: 'open' as const,
  summary: '',
  entries: [
    { entityId: 'ent-1', role: 'protagonista', description: 'un chico', state: '' },
    { entityId: 'ent-2', role: 'rival', description: 'RIAN-DESC', state: '' },
  ],
  newEntityIds: ['ent-2'],
};

describe('buildBatchSummaryPrompt', () => {
  const out = buildBatchSummaryPrompt({
    styleGuide: '# Guía\n- Nim se conserva',
    registry,
    batch,
    previousSummary: 'PREV-SUMMARY',
  });

  it('asks for a Spanish summary without future spoilers, with the style guide', () => {
    expect(out.systemInstruction).toContain('español');
    expect(out.systemInstruction).toContain('spoilers');
    expect(out.systemInstruction).toContain('Nim se conserva');
  });
  it('lists the batch range and its entries with the current Spanish name', () => {
    expect(out.userContent).toContain('26');
    expect(out.userContent).toContain('50');
    expect(out.userContent).toContain('시로네 | Shirone | protagonista | un chico');
    expect(out.userContent).toContain('RIAN-DESC');
  });
  it('marks debuts and includes the previous summary only when given', () => {
    expect(out.userContent).toContain('PREV-SUMMARY');
    expect(out.userContent).toMatch(/Rian[^\n]*\(nueva\)/);
    const first = buildBatchSummaryPrompt({ styleGuide: 'x', registry, batch });
    expect(first.userContent).not.toContain('PREV-SUMMARY');
  });
  it('is deterministic', () => {
    expect(buildBatchSummaryPrompt({ styleGuide: 'x', registry, batch })).toEqual(
      buildBatchSummaryPrompt({ styleGuide: 'x', registry, batch }),
    );
  });
});
