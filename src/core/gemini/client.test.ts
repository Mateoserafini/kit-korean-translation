import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { costUsd } from '../cost';
import { callGemini, type FetchLike, type FetchResponse } from './client';
import { toRunLog } from './runLog';

const KEY = 'SECRET-KEY-123';
const Schema = z.object({ a: z.string(), b: z.string().optional() });
const schema = { type: 'object' };

function res(status: number, body: unknown, headers: Record<string, string> = {}): FetchResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}
function okBody(text: string, extra: object = {}, finishReason = 'STOP') {
  return {
    candidates: [{ content: { parts: [{ text }] }, finishReason }],
    usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 300 },
    ...extra,
  };
}
function setup(responses: (FetchResponse | Error)[]) {
  const calls: { url: string; init: Parameters<FetchLike>[1] }[] = [];
  const sleeps: number[] = [];
  let t = 0;
  const queue = [...responses];
  const deps = {
    fetch: (async (url, init) => {
      calls.push({ url, init });
      const r = queue.shift();
      if (!r) throw new Error('no more responses');
      if (r instanceof Error) throw r;
      return r;
    }) as FetchLike,
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
    now: () => (t += 10),
  };
  return { deps, calls, sleeps };
}
const req = {
  apiKey: KEY,
  model: 'gemini-4-hydrogen',
  systemInstruction: 'sys',
  prompt: 'hi',
  responseSchema: schema,
  zodSchema: Schema,
};

describe('callGemini', () => {
  it('returns data, usage (output includes thoughts) and duration on STOP', async () => {
    const { deps } = setup([res(200, okBody('{"a":"x"}'))]);
    const r = await callGemini(req, deps);
    expect(r).toEqual({
      ok: true,
      data: { a: 'x' },
      usage: { inputTokens: 1000, outputTokens: 500 },
      finishReason: 'STOP',
      durationMs: 10,
    });
  });

  it('sends the key only in the header and the config in the body', async () => {
    const { deps, calls } = setup([res(200, okBody('{"a":"x"}'))]);
    await callGemini(req, deps);
    const { url, init } = calls[0]!;
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
    );
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(KEY);
    expect(url).not.toContain(KEY);
    expect(init.body).not.toContain(KEY);
    const body = JSON.parse(init.body!);
    expect(body.contents[0].parts[0].text).toBe('hi');
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.generationConfig).toEqual({
      responseMimeType: 'application/json',
      responseSchema: schema,
      maxOutputTokens: 65536,
    });
  });

  it('honors a custom maxOutputTokens and omits systemInstruction when absent', async () => {
    const { deps, calls } = setup([res(200, okBody('{"a":"x"}'))]);
    await callGemini({ ...req, systemInstruction: undefined, maxOutputTokens: 1234 }, deps);
    const body = JSON.parse(calls[0]!.init.body!);
    expect(body.generationConfig.maxOutputTokens).toBe(1234);
    expect('systemInstruction' in body).toBe(false);
  });

  it('strips nulls before Zod validation', async () => {
    const { deps } = setup([res(200, okBody('{"a":"x","b":null}'))]);
    const r = await callGemini(req, deps);
    expect(r.ok && r.data).toEqual({ a: 'x' });
  });

  it('treats MAX_TOKENS as an error, never partial success', async () => {
    const { deps } = setup([res(200, okBody('{"a":"x"}', {}, 'MAX_TOKENS'))]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.finishReason).toBe('MAX_TOKENS');
      expect(r.error).toContain('MAX_TOKENS');
      expect(r.usage).toEqual({ inputTokens: 1000, outputTokens: 500 });
    }
  });

  it('treats SAFETY as an error', async () => {
    const { deps } = setup([res(200, okBody('', {}, 'SAFETY'))]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.finishReason).toBe('SAFETY');
  });

  it('treats promptFeedback blockReason as an error', async () => {
    const { deps } = setup([res(200, { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('PROHIBITED_CONTENT');
  });

  it('errors when there are no candidates', async () => {
    const { deps } = setup([res(200, {})]);
    const r = await callGemini(req, deps);
    expect(r).toMatchObject({ ok: false, error: 'Response has no candidates' });
  });

  it('errors on invalid JSON output', async () => {
    const { deps } = setup([res(200, okBody('not json'))]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.finishReason).toBe('STOP');
  });

  it('errors with a short issue summary on Zod failure', async () => {
    const { deps } = setup([res(200, okBody('{"a":5}'))]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^Schema validation failed: a: /);
  });

  it('retries 429 then succeeds with the expected delays', async () => {
    const { deps, sleeps, calls } = setup([
      res(429, 'slow down'),
      res(503, 'busy'),
      res(200, okBody('{"a":"x"}')),
    ]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([2000, 4000]);
  });

  it('gives up after 5 attempts on 503', async () => {
    const { deps, sleeps, calls } = setup(Array.from({ length: 5 }, () => res(503, 'busy')));
    const r = await callGemini(req, deps);
    expect(calls).toHaveLength(5);
    expect(sleeps).toEqual([2000, 4000, 8000, 16000]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('HTTP 503');
  });

  it('retries network errors', async () => {
    const { deps, calls } = setup([new Error('ECONNRESET'), res(200, okBody('{"a":"x"}'))]);
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('does not retry other 4xx', async () => {
    const { deps, sleeps, calls } = setup([res(400, 'bad request')]);
    const r = await callGemini(req, deps);
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
    expect(r).toMatchObject({ ok: false });
  });

  it('honors Retry-After seconds, capped', async () => {
    const a = setup([res(429, '', { 'retry-after': '7' }), res(200, okBody('{"a":"x"}'))]);
    await callGemini(req, a.deps);
    expect(a.sleeps).toEqual([7000]);
    const b = setup([res(429, '', { 'retry-after': '9999' }), res(200, okBody('{"a":"x"}'))]);
    await callGemini(req, b.deps);
    expect(b.sleeps).toEqual([60000]);
  });

  it('never retries sooner than the backoff, even with Retry-After: 0', async () => {
    const a = setup([res(429, '', { 'retry-after': '0' }), res(200, okBody('{"a":"x"}'))]);
    await callGemini(req, a.deps);
    expect(a.sleeps).toEqual([2000]);
    const b = setup([
      res(503, ''),
      res(429, '', { 'retry-after': '1' }),
      res(200, okBody('{"a":"x"}')),
    ]);
    await callGemini(req, b.deps);
    expect(b.sleeps).toEqual([2000, 4000]);
  });

  it('aborts a request that exceeds the timeout and retries it as a network error', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const sleeps: number[] = [];
    let calls = 0;
    const deps = {
      fetch: ((_url, init) => {
        calls++;
        signals.push(init.signal);
        if (calls === 2) return Promise.resolve(res(200, okBody('{"a":"x"}')));
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('This operation was aborted')),
          );
        });
      }) as FetchLike,
      sleep: async (ms: number) => {
        sleeps.push(ms);
      },
      now: () => Date.now(),
      timeoutMs: 20,
    };
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(true);
    expect(calls).toBe(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(sleeps).toEqual([2000]);
  });

  it('reports a timeout after the last attempt', async () => {
    const deps = {
      fetch: ((_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as FetchLike,
      sleep: async () => undefined,
      now: () => Date.now(),
      timeoutMs: 5,
    };
    const r = await callGemini(req, deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('timed out after 5 ms');
  });

  it('never leaks the API key in error strings', async () => {
    const cases: (FetchResponse | Error)[][] = [
      [res(400, `invalid key ${KEY}`)],
      Array.from({ length: 5 }, () => res(500, `oops ${KEY}`)),
      Array.from({ length: 5 }, () => new Error(`failed for ${KEY}`)),
    ];
    for (const c of cases) {
      const { deps } = setup(c);
      const r = await callGemini(req, deps);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(JSON.stringify(r)).not.toContain(KEY);
    }
  });
});

describe('toRunLog', () => {
  const info = {
    id: 3,
    chunk: { batchId: 1, chunkId: 2, fromChapter: 6, toChapter: 10 },
    model: 'gemini-4-hydrogen',
    startedAt: '2026-01-01T00:00:00.000Z',
  };
  it('builds a log with cost for a success', () => {
    const log = toRunLog(
      {
        ok: true,
        data: {},
        usage: { inputTokens: 40_000, outputTokens: 2_000 },
        finishReason: 'STOP',
        durationMs: 99,
      },
      info,
    );
    expect(log).toMatchObject({
      id: 3,
      inputTokens: 40_000,
      outputTokens: 2_000,
      finishReason: 'STOP',
      durationMs: 99,
    });
    expect(log.costUsd).toBeCloseTo(costUsd({ inputTokens: 40_000, outputTokens: 2_000 }));
    expect('error' in log).toBe(false);
  });
  it('records the error and zero tokens for a failure without usage', () => {
    const log = toRunLog({ ok: false, error: 'boom', durationMs: 5 }, info);
    expect(log).toMatchObject({
      error: 'boom',
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      finishReason: 'ERROR',
    });
  });
});
