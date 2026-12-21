import type { ReviewPhase, ReviewState } from '@core/index';

/** Review state as the engine holds it: absent `phase` / `reviewedCount` of old files are filled in. */
export type LoopState = ReviewState & { phase: ReviewPhase; reviewedCount: number };

export interface Totals {
  inputTokens: number;
  outputTokens: number;
  /** Runs of models without a known price count in the tokens but not here. */
  costUsd: number;
  /** Runs without `costUsd` (unknown model price): the cost above is incomplete when this is above 0. */
  unpricedRuns: number;
}

/** What the Bucle screen needs: loop state plus derived progress, tokens and cost for the footer (spec §5). */
export interface ReviewStatus {
  /** null until the loop is started for the novel. */
  state: LoopState | null;
  /** Pause only stops scheduling new Gemini calls; an in-flight one may still finish. */
  paused: boolean;
  /** Chapter range of the current chunk. */
  chunk: { fromChapter: number; toChapter: number } | null;
  batchCount: number;
  chunksInBatch: number;
  pendingCount: number;
  /** The next chunk is being extracted in the background. */
  preExtracting: boolean;
  /** Model of the last extraction or summary run (the fallback's when it had to step in); null before any run. */
  model?: string | null;
  totals: { chunk: Totals; total: Totals };
}

/** Payload of the `review:updated` push. */
export interface ReviewUpdate {
  novelDir: string;
  status: ReviewStatus;
}

/** Why a requested chapter was not queued for translation. */
export type TranslationSkipReason =
  'unknown-chapter' | 'batch-open' | 'already-translated' | 'already-queued';

export interface TranslationChapterInfo {
  number: number;
  batchId: number;
  /** Only chapters of closed batches can be translated (spec §4b). */
  batchClosed: boolean;
  /** File name inside the output folder when the chapter already has a translation. */
  translatedFile?: string;
}

/** Settings in effect, with the defaults and inferences applied. */
export interface TranslationConfigInUse {
  /** Configured or inferred from existing translations; null when neither exists. */
  spanishTitle: string | null;
  outputDir: string;
  /** Configured, or the sibling `<novel> Translated` folder when it exists; null when none. */
  englishDir: string | null;
}

export interface TranslationRunnerState {
  /** A chapter is being translated, or the queue is being worked through. */
  running: boolean;
  /** Pause only stops scheduling new chapters; an in-flight call finishes. */
  paused: boolean;
  current: number | null;
  queue: number[];
  done: number[];
  failed: { chapter: number; error: string }[];
}

/** What the Traducir screen needs: per-chapter state, runner progress, settings and cost. */
export interface TranslationStatus {
  config: TranslationConfigInUse;
  chapters: TranslationChapterInfo[];
  runner: TranslationRunnerState;
  /** Tokens and cost of the `translation` runs; `lastChapter` is the most recent translated chapter's. */
  totals: { total: Totals; lastChapter: Totals | null };
  /** Model of the last translation run (the fallback's when it had to step in); null before any run. */
  model?: string | null;
}

export interface TranslationStartResult {
  queued: number[];
  skipped: { chapter: number; reason: TranslationSkipReason }[];
  status: TranslationStatus;
}

/** Payload of the `translation:updated` push. */
export interface TranslationUpdate {
  novelDir: string;
  status: TranslationStatus;
}
