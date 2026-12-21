import { describe, expect, it } from 'vitest';
import type { FetchLike, FetchResponse } from './client';
import { listModels } from './listModels';

const KEY = 'SECRET-KEY-123';
const res = (status: number, body: unknown): FetchResponse => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

function setup(responses: (FetchResponse | Error)[]) {
  const calls: { url: string; init: Parameters<FetchLike>[1] }[] = [];
  const queue = [...responses];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const r = queue.shift();
    if (!r) throw new Error('no more responses');
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetch, calls };
}
const m = (name: string, methods: string[], extra: object = {}) => ({
  name,
  displayName: name.toUpperCase(),
  inputTokenLimit: 1000,
  outputTokenLimit: 100,
  supportedGenerationMethods: methods,
  ...extra,
});

describe('listModels', () => {
  it('keeps generateContent models and maps them', async () => {
    const { fetch, calls } = setup([
      res(200, {
        models: [
          m('models/gemini-helium', ['generateContent', 'countTokens'], { thinking: true }),
          m('models/embed-1', ['embedContent']),
          { name: 'models/gemini-x', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    ]);
    const r = await listModels(KEY, { fetch });
    expect(r).toEqual({
      ok: true,
      models: [
        {
          id: 'gemini-helium',
          displayName: 'MODELS/GEMINI-HELIUM',
          inputTokenLimit: 1000,
          outputTokenLimit: 100,
          thinking: true,
        },
        {
          id: 'gemini-x',
          displayName: 'gemini-x',
          inputTokenLimit: null,
          outputTokenLimit: null,
          thinking: false,
        },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.method).toBe('GET');
  });

  it('follows pageToken until the last page', async () => {
    const { fetch, calls } = setup([
      res(200, { models: [m('models/a', ['generateContent'])], nextPageToken: 'T2' }),
      res(200, { models: [m('models/b', ['generateContent'])] }),
    ]);
    const r = await listModels(KEY, { fetch });
    expect(r.ok && r.models.map((x) => x.id)).toEqual(['a', 'b']);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).not.toContain('pageToken');
    expect(calls[1]!.url).toContain('pageToken=T2');
    expect(calls[1]!.url).toContain('/v1beta/models');
  });

  it('sends the key only in the x-goog-api-key header', async () => {
    const { fetch, calls } = setup([res(200, { models: [] })]);
    await listModels(KEY, { fetch });
    expect(calls[0]!.init.headers['x-goog-api-key']).toBe(KEY);
    expect(calls[0]!.url).not.toContain(KEY);
    expect(calls[0]!.init.body ?? '').not.toContain(KEY);
  });

  it('reports an HTTP error without the key', async () => {
    const { fetch } = setup([res(403, `denied for ${KEY}`)]);
    const r = await listModels(KEY, { fetch });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain('403');
    expect(r.error).not.toContain(KEY);
  });

  it('reports a network error without the key', async () => {
    const { fetch } = setup([new Error(`connect failed ${KEY}`)]);
    const r = await listModels(KEY, { fetch });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).not.toContain(KEY);
  });

  it('reports an invalid response', async () => {
    const { fetch } = setup([res(200, { models: 'nope' })]);
    const r = await listModels(KEY, { fetch });
    expect(r.ok).toBe(false);
    const { fetch: f2 } = setup([res(200, 'not json')]);
    expect((await listModels(KEY, { fetch: f2 })).ok).toBe(false);
  });
});
