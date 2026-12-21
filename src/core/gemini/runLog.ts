import { costForModel } from '../cost';
import type { RunLog } from '../schemas';
import type { GeminiResult } from './client';

export interface RunLogInput {
  id: number;
  chunk: RunLog['chunk'];
  model: string;
  startedAt: string;
}

/** Builds the `runs/NNNN.json` entry of one Gemini call, successful or not. */
export function toRunLog(result: GeminiResult<unknown>, info: RunLogInput): RunLog {
  const usage = result.usage ?? { inputTokens: 0, outputTokens: 0 };
  const cost = costForModel(usage, info.model, info.startedAt);
  return {
    id: info.id,
    chunk: info.chunk,
    model: info.model,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    ...(cost !== undefined && { costUsd: cost }),
    finishReason: result.finishReason ?? 'ERROR',
    ...(result.ok ? {} : { error: result.error }),
    startedAt: info.startedAt,
    durationMs: result.durationMs,
  };
}
