import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { FetchLike } from '../../core/gemini';
import { createGeminiClient } from './client';

const base = { prompt: 'p', responseSchema: {}, zodSchema: z.object({ a: z.string() }) };

describe('createGeminiClient', () => {
  it('loads the key and calls Gemini through fetch', async () => {
    let seen: Parameters<FetchLike>[1] | undefined;
    const fetch: FetchLike = async (_u, init) => {
      seen = init;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"a":"x"}' }] }, finishReason: 'STOP' }],
            usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2 },
          }),
      };
    };
    const c = createGeminiClient({ loadApiKey: async () => 'k', fetch });
    const r = await c.generate({ ...base, model: 'm' });
    expect(r.ok && r.data).toEqual({ a: 'x' });
    expect(seen?.headers['x-goog-api-key']).toBe('k');
  });

  it('returns an error result when there is no key', async () => {
    const c = createGeminiClient({ loadApiKey: async () => null });
    const r = await c.generate({ ...base, model: 'm' });
    expect(r).toMatchObject({ ok: false, error: 'No API key configured' });
  });

  it('returns an error result when loading the key throws', async () => {
    const c = createGeminiClient({
      loadApiKey: async () => {
        throw new Error('Secure storage is not available on this system');
      },
    });
    const r = await c.generate({ ...base, model: 'm' });
    expect(r).toMatchObject({ ok: false });
  });
});
