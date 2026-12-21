import { z } from 'zod';
import type { FetchLike } from './client';

export const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_PAGES = 20;
const TIMEOUT_MS = 30_000;

/** A model the user's key can call with `generateContent`. */
export interface AvailableModel {
  /** Without the `models/` prefix. */
  id: string;
  displayName: string;
  inputTokenLimit: number | null;
  outputTokenLimit: number | null;
  thinking: boolean;
}

export type ListModelsResult =
  { ok: true; models: AvailableModel[] } | { ok: false; error: string };

const Page = z.object({
  models: z
    .array(
      z.object({
        name: z.string().min(1),
        displayName: z.string().optional(),
        inputTokenLimit: z.number().optional(),
        outputTokenLimit: z.number().optional(),
        supportedGenerationMethods: z.array(z.string()).default([]),
        thinking: z.boolean().optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

/** Lists the models of `GET /v1beta/models`. Never throws; errors are in Spanish and never contain the key. */
export async function listModels(
  apiKey: string,
  deps: { fetch: FetchLike },
): Promise<ListModelsResult> {
  const redact = (s: string) => (apiKey ? s.split(apiKey).join('[oculta]') : s);
  const fail = (error: string): ListModelsResult => ({ ok: false, error: redact(error) });
  const models: AvailableModel[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `${MODELS_URL}?pageSize=1000${query}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let text: string;
    try {
      const res = await deps.fetch(url, {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: controller.signal,
      });
      text = await res.text();
      if (!res.ok) {
        return fail(
          `No se pudo consultar la lista de modelos (HTTP ${res.status}): ${text.slice(0, 300)}`,
        );
      }
    } catch (e) {
      return fail(
        `No se pudo consultar la lista de modelos: ${e instanceof Error ? e.message : 'error de red'}`,
      );
    } finally {
      clearTimeout(timer);
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return fail('La lista de modelos llegó en un formato inválido.');
    }
    const parsed = Page.safeParse(json);
    if (!parsed.success) return fail('La lista de modelos llegó en un formato inválido.');
    for (const m of parsed.data.models) {
      if (!m.supportedGenerationMethods.includes('generateContent')) continue;
      const id = m.name.replace(/^models\//, '');
      models.push({
        id,
        displayName: m.displayName ?? id,
        inputTokenLimit: m.inputTokenLimit ?? null,
        outputTokenLimit: m.outputTokenLimit ?? null,
        thinking: m.thinking ?? false,
      });
    }
    pageToken = parsed.data.nextPageToken || undefined;
    if (!pageToken) break;
  }
  return { ok: true, models };
}
