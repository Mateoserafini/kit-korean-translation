import type { z } from 'zod';
import type { TokenUsage } from '../cost';
import { supportsThinkingLevel } from '../models';
import type { ThinkingLevel } from '../schemas';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_MAX_OUTPUT_TOKENS = 65536;
export const MAX_ATTEMPTS = 5;
export const BASE_DELAY_MS = 2000;
export const MAX_RETRY_DELAY_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 180_000;

export interface FetchResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<FetchResponse>;

export interface GeminiDeps {
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Per-request timeout; a timed-out attempt is retried like a network error. */
  timeoutMs?: number;
}

export interface GeminiRequest<T> {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  prompt: string;
  responseSchema: unknown;
  zodSchema: z.ZodType<T>;
  maxOutputTokens?: number;
  /** Sent as `thinkingConfig.thinkingLevel`; left out when the catalog says the model lacks that level. */
  thinkingLevel?: ThinkingLevel;
}

export type GeminiResult<T> =
  | { ok: true; data: T; usage: TokenUsage; finishReason: string; durationMs: number }
  | { ok: false; error: string; usage?: TokenUsage; finishReason?: string; durationMs: number };

/** Gemini may send `null` for optional fields; drop them so Zod's `optional()` accepts the value. */
export function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== null) out[k] = stripNulls(v);
    return out;
  }
  return value;
}

function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const backoff = BASE_DELAY_MS * 2 ** (attempt - 1);
  const seconds = retryAfter === null ? NaN : Number(retryAfter);
  // Retry-After can only lengthen the wait: `Retry-After: 0` must not turn into an immediate retry.
  const serverDelay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 0;
  return Math.min(Math.max(serverDelay, backoff), MAX_RETRY_DELAY_MS);
}

interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

function toUsage(meta: UsageMetadata | undefined): TokenUsage | undefined {
  if (!meta) return undefined;
  return {
    inputTokens: meta.promptTokenCount ?? 0,
    outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
  };
}

function summarizeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

/** Calls Gemini with a JSON schema. Never throws for API or validation errors. */
export async function callGemini<T>(
  req: GeminiRequest<T>,
  deps: GeminiDeps,
): Promise<GeminiResult<T>> {
  const start = deps.now();
  const redact = (s: string) => (req.apiKey ? s.split(req.apiKey).join('[redacted]') : s);
  const fail = (
    error: string,
    extra: { usage?: TokenUsage; finishReason?: string } = {},
  ): GeminiResult<T> => ({
    ok: false,
    error: redact(error),
    ...extra,
    durationMs: deps.now() - start,
  });

  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
    ...(req.systemInstruction
      ? { systemInstruction: { parts: [{ text: req.systemInstruction }] } }
      : {}),
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: req.responseSchema,
      maxOutputTokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      ...(req.thinkingLevel &&
        supportsThinkingLevel(req.model, req.thinkingLevel) && {
          thinkingConfig: { thinkingLevel: req.thinkingLevel },
        }),
    },
  });
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(req.model)}:generateContent`;
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': req.apiKey };

  let text: string;
  for (let attempt = 1; ; attempt++) {
    let retryAfter: string | null = null;
    let failure: string;
    const timeoutMs = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const res = await deps.fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      const resText = await res.text();
      if (res.ok) {
        text = resText;
        break;
      }
      retryAfter = res.headers.get('retry-after');
      failure = `HTTP ${res.status}: ${resText.slice(0, 300)}`;
      if (res.status !== 429 && res.status < 500) return fail(failure);
    } catch (e) {
      failure = timedOut
        ? `Network error: request timed out after ${timeoutMs} ms`
        : `Network error: ${e instanceof Error ? e.message : 'unknown'}`;
    } finally {
      clearTimeout(timer);
    }
    if (attempt >= MAX_ATTEMPTS) return fail(`${failure} (after ${attempt} attempts)`);
    await deps.sleep(retryDelayMs(attempt, retryAfter));
  }

  let json: {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: UsageMetadata;
  };
  try {
    json = JSON.parse(text);
  } catch {
    return fail('Invalid JSON in API response');
  }
  const usage = toUsage(json.usageMetadata);
  const blockReason = json.promptFeedback?.blockReason;
  if (blockReason)
    return fail(`Prompt blocked: ${blockReason}`, { usage, finishReason: blockReason });
  const candidate = json.candidates?.[0];
  if (!candidate) return fail('Response has no candidates', { usage });
  const finishReason = candidate.finishReason ?? 'UNKNOWN';
  if (finishReason !== 'STOP') {
    return fail(`finishReason ${finishReason}`, { usage, finishReason });
  }
  const out = candidate.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    return fail('Model output is not valid JSON', { usage, finishReason });
  }
  const checked = req.zodSchema.safeParse(stripNulls(parsed));
  if (!checked.success) {
    return fail(`Schema validation failed: ${summarizeIssues(checked.error)}`, {
      usage,
      finishReason,
    });
  }
  return {
    ok: true,
    data: checked.data,
    usage: usage ?? { inputTokens: 0, outputTokens: 0 },
    finishReason,
    durationMs: deps.now() - start,
  };
}
