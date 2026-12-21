import { findModel } from './models';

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

/** Rates valid on `date` (a Date or an ISO string) for a catalog model; undefined when the price is unknown. */
export function priceFor(model: string, date: Date | string): Rates | undefined {
  const day = (typeof date === 'string' ? date : date.toISOString()).slice(0, 10);
  const valid = (findModel(model)?.prices ?? []).filter((p) => (p.effectiveFrom ?? '') <= day);
  const latest = valid
    .sort((a, b) => (a.effectiveFrom ?? '').localeCompare(b.effectiveFrom ?? ''))
    .pop();
  return (
    latest && { inputPerMillion: latest.inputPerMillion, outputPerMillion: latest.outputPerMillion }
  );
}

/** Cost with the price of the model actually used; undefined when that price is unknown. */
export function costForModel(
  usage: TokenUsage,
  model: string,
  date: Date | string,
): number | undefined {
  const rates = priceFor(model, date);
  return rates && costUsd(usage, rates);
}

export function costUsd(usage: TokenUsage, rates: Rates = DEFAULT_RATES): number {
  return (
    (usage.inputTokens * rates.inputPerMillion + usage.outputTokens * rates.outputPerMillion) /
    1_000_000
  );
}
