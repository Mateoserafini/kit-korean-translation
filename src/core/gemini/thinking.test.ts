import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { callGemini, type FetchLike } from './client';
import { toRunLog } from './runLog';

function run(model: string, thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh') {
  const bodies: Record<string, unknown>[] = [];
  const fetch: FetchLike = async (_url, init) => {
    bodies.push(JSON.parse(init.body ?? '{}') as Record<string, unknown>);
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () =>
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"a":"x"}' }] }, finishReason: 'STOP' }],
        }),
    };
  };
  const promise = callGemini(
    {
      apiKey: 'k',
      model,
      prompt: 'p',
      responseSchema: {},
      zodSchema: z.object({ a: z.string() }),
      ...(thinkingLevel && { thinkingLevel }),
    },
    { fetch, sleep: async () => undefined, now: () => 0 },
  );
  return { promise, bodies };
}
const gen = (body: Record<string, unknown> | undefined) =>
  body?.generationConfig as Record<string, unknown>;

describe('thinking level in the request', () => {
  it('sends generationConfig.thinkingConfig.thinkingLevel when set', async () => {
    const { promise, bodies } = run('gemini-helium', 'medium');
    await promise;
    expect(gen(bodies[0]).thinkingConfig).toEqual({ thinkingLevel: 'medium' });
  });

  it('omits thinkingConfig when no level is set', async () => {
    const { promise, bodies } = run('gemini-helium');
    await promise;
    expect(gen(bodies[0])).not.toHaveProperty('thinkingConfig');
  });

  it('omits an unsupported level (Hydrogen has no minimal) instead of failing', async () => {
    const { promise, bodies } = run('gemini-4-hydrogen', 'minimal');
    expect((await promise).ok).toBe(true);
    expect(gen(bodies[0])).not.toHaveProperty('thinkingConfig');
  });

  it('sends the level to a model that is not in the catalog', async () => {
    const { promise, bodies } = run('custom-x', 'high');
    await promise;
    expect(gen(bodies[0]).thinkingConfig).toEqual({ thinkingLevel: 'high' });
  });

  it('never sends temperature, top_p or top_k', async () => {
    const { promise, bodies } = run('gemini-helium', 'low');
    await promise;
    const text = JSON.stringify(bodies[0]);
    expect(text).not.toMatch(/temperature|top_?p|top_?k/i);
  });
});

describe('toRunLog cost by model', () => {
  const chunk = { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 2 };
  const result = {
    ok: true as const,
    data: {},
    usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
    finishReason: 'STOP',
    durationMs: 1,
  };
  const at = (model: string, startedAt = '2026-12-19T00:00:00.000Z') =>
    toRunLog(result, { id: 1, chunk, model, startedAt });

  it('uses the price of the model used and the run date', () => {
    expect(at('gemini-4-carbon').costUsd).toBeCloseTo(24);
    expect(at('gemini-3.8-flash').costUsd).toBeCloseTo(4.5);
    expect(at('gemini-3.8-flash', '2027-01-02T00:00:00.000Z').costUsd).toBeCloseTo(9);
  });

  it('leaves the cost out for an unknown model but keeps the tokens', () => {
    const log = at('custom-x');
    expect(log).not.toHaveProperty('costUsd');
    expect(log.inputTokens).toBe(1_000_000);
    expect(log.outputTokens).toBe(1_000_000);
  });
});
