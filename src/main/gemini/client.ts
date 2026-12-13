import {
  callGemini,
  type FetchLike,
  type GeminiRequest,
  type GeminiResult,
} from '../../core/gemini';

export interface GeminiClientDeps {
  loadApiKey: () => Promise<string | null>;
  fetch?: FetchLike;
}

export type GenerateRequest<T> = Omit<GeminiRequest<T>, 'apiKey'>;

export function createGeminiClient({ loadApiKey, fetch: fetchImpl }: GeminiClientDeps) {
  return {
    async generate<T>(req: GenerateRequest<T>): Promise<GeminiResult<T>> {
      const started = Date.now();
      let apiKey: string | null;
      try {
        apiKey = await loadApiKey();
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : 'Could not read the API key',
          durationMs: Date.now() - started,
        };
      }
      if (!apiKey) {
        return { ok: false, error: 'No API key configured', durationMs: Date.now() - started };
      }
      return callGemini(
        { ...req, apiKey },
        {
          fetch: fetchImpl ?? ((url, init) => fetch(url, init)),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          now: () => Date.now(),
        },
      );
    },
  };
}
