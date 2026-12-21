import {
  callGemini,
  listModels,
  type FetchLike,
  type GeminiRequest,
  type GeminiResult,
  type ListModelsResult,
} from '../../core/gemini';

export interface GeminiClientDeps {
  loadApiKey: () => Promise<string | null>;
  fetch?: FetchLike;
}

export type GenerateRequest<T> = Omit<GeminiRequest<T>, 'apiKey'>;

export function createGeminiClient({ loadApiKey, fetch: fetchImpl }: GeminiClientDeps) {
  const realFetch: FetchLike = (url, init) => fetch(url, init);
  return {
    /** Models the stored key can call with `generateContent`; errors are Spanish messages without the key. */
    async listModels(): Promise<ListModelsResult> {
      let apiKey: string | null;
      try {
        apiKey = await loadApiKey();
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : 'No se pudo leer la API key.',
        };
      }
      if (!apiKey) {
        return {
          ok: false,
          error: 'Falta la API key: guárdala en Ajustes para consultar los modelos.',
        };
      }
      return listModels(apiKey, { fetch: fetchImpl ?? realFetch });
    },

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
          fetch: fetchImpl ?? realFetch,
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          now: () => Date.now(),
        },
      );
    },
  };
}
