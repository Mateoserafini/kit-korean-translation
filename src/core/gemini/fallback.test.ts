import { describe, expect, it } from 'vitest';
import type { GeminiResult } from './client';
import { runWithFallback } from './fallback';

const good: GeminiResult<string> = {
  ok: true,
  data: 'x',
  usage: { inputTokens: 1, outputTokens: 1 },
  finishReason: 'STOP',
  durationMs: 1,
};
const bad: GeminiResult<string> = { ok: false, error: 'HTTP 503', durationMs: 1 };

function setup(outcomes: Record<string, GeminiResult<string> | Error>) {
  const calls: { model: string; thinkingLevel?: string }[] = [];
  const call = async (t: { model: string; thinkingLevel?: string }) => {
    calls.push(t);
    const o = outcomes[t.model] ?? bad;
    if (o instanceof Error) throw o;
    return o;
  };
  return { calls, call };
}
const now = () => 0;

describe('runWithFallback', () => {
  it('uses only the primary when it succeeds', async () => {
    const { calls, call } = setup({ a: good });
    const r = await runWithFallback({ model: 'a', fallback: 'b', thinkingLevel: 'low' }, call, now);
    expect(calls).toEqual([{ model: 'a', thinkingLevel: 'low' }]);
    expect(r.model).toBe('a');
    expect(r.result).toBe(good);
    expect(r.attempts.map((x) => x.model)).toEqual(['a']);
  });

  it('runs the fallback once when the primary fails', async () => {
    const { calls, call } = setup({ a: bad, b: good });
    const r = await runWithFallback({ model: 'a', fallback: 'b' }, call, now);
    expect(calls.map((c) => c.model)).toEqual(['a', 'b']);
    expect(r.model).toBe('b');
    expect(r.result).toBe(good);
    expect(r.attempts.map((x) => [x.model, x.result.ok])).toEqual([
      ['a', false],
      ['b', true],
    ]);
    expect(r.attempts[0]!.startedAt).toBe(new Date(0).toISOString());
  });

  it('returns the fallback failure when both fail, with both attempts', async () => {
    const { call } = setup({
      a: bad,
      b: { ok: false, error: 'finishReason MAX_TOKENS', durationMs: 1 },
    });
    const r = await runWithFallback({ model: 'a', fallback: 'b' }, call, now);
    expect(r.model).toBe('b');
    expect(r.result).toMatchObject({ ok: false, error: 'finishReason MAX_TOKENS' });
    expect(r.attempts).toHaveLength(2);
  });

  it('does not run a fallback that is not configured or equals the primary', async () => {
    const a = setup({ a: bad });
    const r1 = await runWithFallback({ model: 'a' }, a.call, now);
    expect(a.calls).toHaveLength(1);
    expect(r1.result.ok).toBe(false);
    const b = setup({ a: bad });
    await runWithFallback({ model: 'a', fallback: 'a' }, b.call, now);
    expect(b.calls).toHaveLength(1);
  });

  it('treats a thrown call as a failure', async () => {
    const { call } = setup({ a: new Error('boom'), b: good });
    const r = await runWithFallback({ model: 'a', fallback: 'b' }, call, now);
    expect(r.model).toBe('b');
    expect(r.attempts[0]!.result).toMatchObject({ ok: false, error: 'boom' });
  });
});
