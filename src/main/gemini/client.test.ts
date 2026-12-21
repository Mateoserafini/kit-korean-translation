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

describe('createGeminiClient.listModels', () => {
  const page = {
    models: [
      { name: 'models/gemini-helium', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
    ],
  };

  it('loads the key and lists models with the key only in the header', async () => {
    let seen: { url: string; init: Parameters<FetchLike>[1] } | undefined;
    const fetch: FetchLike = async (url, init) => {
      seen = { url, init };
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(page),
      };
    };
    const c = createGeminiClient({ loadApiKey: async () => 'SECRET', fetch });
    const r = await c.listModels();
    expect(r.ok && r.models.map((m) => m.id)).toEqual(['gemini-helium']);
    expect(seen?.init.headers['x-goog-api-key']).toBe('SECRET');
    expect(seen?.url).not.toContain('SECRET');
  });

  it('asks for the key in Spanish when there is none', async () => {
    const c = createGeminiClient({ loadApiKey: async () => null });
    expect(await c.listModels()).toEqual({
      ok: false,
      error: 'Falta la API key: guárdala en Ajustes para consultar los modelos.',
    });
  });

  it('returns an error result when loading the key throws', async () => {
    const c = createGeminiClient({
      loadApiKey: async () => {
        throw new Error('Secure storage is not available on this system');
      },
    });
    expect(await c.listModels()).toMatchObject({ ok: false });
  });
});
