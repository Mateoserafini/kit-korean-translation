import type { ReviewPhase, ReviewState } from '@core/index';

/** Review state as the engine holds it: absent `phase` / `reviewedCount` of old files are filled in. */
export type LoopState = ReviewState & { phase: ReviewPhase; reviewedCount: number };

export interface Totals {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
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
  totals: { chunk: Totals; total: Totals };
}

/** Payload of the `review:updated` push. */
export interface ReviewUpdate {
  novelDir: string;
  status: ReviewStatus;
}
