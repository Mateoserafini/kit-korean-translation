export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface Rates {
  inputPerMillion: number;
  outputPerMillion: number;
}

/** Standard rates of gemini-4-hydrogen in USD per million tokens (spec §6). */
export const DEFAULT_RATES: Rates = { inputPerMillion: 1.5, outputPerMillion: 7.5 };

export function costUsd(usage: TokenUsage, rates: Rates = DEFAULT_RATES): number {
  return (
    (usage.inputTokens * rates.inputPerMillion + usage.outputTokens * rates.outputPerMillion) /
    1_000_000
  );
}
