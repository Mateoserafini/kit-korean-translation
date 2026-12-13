import { describe, expect, it } from 'vitest';
import { costUsd } from './cost';

describe('costUsd', () => {
  it('uses 1.50 / 7.50 USD per million by default', () => {
    expect(costUsd({ inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(1.5);
    expect(costUsd({ inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(7.5);
    expect(costUsd({ inputTokens: 40_000, outputTokens: 2_000 })).toBeCloseTo(0.075);
  });
  it('is zero without tokens', () => {
    expect(costUsd({ inputTokens: 0, outputTokens: 0 })).toBe(0);
  });
  it('accepts custom rates', () => {
    expect(
      costUsd(
        { inputTokens: 1_000_000, outputTokens: 1_000_000 },
        { inputPerMillion: 0.75, outputPerMillion: 3.75 },
      ),
    ).toBeCloseTo(4.5);
  });
});
