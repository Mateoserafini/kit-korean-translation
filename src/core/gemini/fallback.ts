import type { TaskModel } from '../schemas';
import type { GeminiResult } from './client';

export interface Attempt<T> {
  model: string;
  startedAt: string;
  result: GeminiResult<T>;
}

export interface FallbackOutcome<T> {
  /** Result of the last attempt: the primary's, or the fallback's when the primary failed. */
  result: GeminiResult<T>;
  /** Model that produced `result`. */
  model: string;
  /** Every call made, in order; each one must be logged as a run with its own model. */
  attempts: Attempt<T>[];
}

/**
 * Runs the primary model and, when that fails in any way (HTTP error after retries, non-STOP finish, invalid
 * output), runs the configured fallback once. A fallback equal to the primary is not worth repeating.
 */
export async function runWithFallback<T>(
  task: TaskModel,
  call: (target: {
    model: string;
    thinkingLevel?: TaskModel['thinkingLevel'];
  }) => Promise<GeminiResult<T>>,
  now: () => number,
): Promise<FallbackOutcome<T>> {
  const attempts: Attempt<T>[] = [];
  const attempt = async (model: string): Promise<GeminiResult<T>> => {
    const startedAt = new Date(now()).toISOString();
    const t0 = now();
    let result: GeminiResult<T>;
    try {
      result = await call({
        model,
        ...(task.thinkingLevel && { thinkingLevel: task.thinkingLevel }),
      });
    } catch (e) {
      result = {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        durationMs: now() - t0,
      };
    }
    attempts.push({ model, startedAt, result });
    return result;
  };

  let model = task.model;
  let result = await attempt(model);
  if (!result.ok && task.fallback && task.fallback !== task.model) {
    model = task.fallback;
    result = await attempt(model);
  }
  return { result, model, attempts };
}
