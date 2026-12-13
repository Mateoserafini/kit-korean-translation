import type {
  BatchSnapshot,
  ChapterPlan,
  EntityRegistry,
  ProjectConfig,
  ReviewState,
  RunLog,
  BatchCloseInput,
  CandidateEdits,
} from '@core/index';
import type { ReviewStatus, ReviewUpdate } from '../main/engine/types';

export type { ReviewStatus, ReviewUpdate };

export interface NovelEntry {
  path: string;
  title: string;
  lastOpenedAt: string;
}

/** Typed bridge exposed as `window.api`. */
export interface KitApi {
  platform: string;
  novels: {
    list(): Promise<NovelEntry[]>;
    /** Shows the folder picker and remembers the choice; null when cancelled. */
    openFolder(): Promise<NovelEntry | null>;
    remove(novelDir: string): Promise<NovelEntry[]>;
  };
  project: {
    /** Creates `.nexus/` when missing and marks the novel as opened. */
    open(novelDir: string): Promise<ProjectConfig>;
    getConfig(novelDir: string): Promise<ProjectConfig>;
    setConfig(novelDir: string, config: ProjectConfig): Promise<ProjectConfig>;
    getStyleGuide(novelDir: string): Promise<string>;
    setStyleGuide(novelDir: string, text: string): Promise<void>;
    getEntities(novelDir: string): Promise<EntityRegistry>;
    setEntities(novelDir: string, registry: EntityRegistry): Promise<EntityRegistry>;
    listBatches(novelDir: string): Promise<BatchSnapshot[]>;
    getBatch(novelDir: string, batchId: number): Promise<BatchSnapshot | null>;
    setBatch(novelDir: string, snapshot: BatchSnapshot): Promise<BatchSnapshot>;
    getReviewState(novelDir: string): Promise<ReviewState | null>;
    setReviewState(novelDir: string, state: ReviewState): Promise<ReviewState>;
    listRuns(novelDir: string): Promise<RunLog[]>;
    listChapters(novelDir: string): Promise<ChapterPlan>;
    readChapter(novelDir: string, chapter: number): Promise<string>;
  };
  gemini: {
    hasKey(): Promise<boolean>;
    /** The key travels renderer -> main only; it is stored with `safeStorage` and never sent back. */
    saveKey(key: string): Promise<void>;
    clearKey(): Promise<void>;
  };
  /** Review loop (spec §4). Every action resolves with the new status; changes are also pushed via `onUpdated`. */
  review: {
    status(novelDir: string): Promise<ReviewStatus>;
    /** Starts the loop, or resumes it (un-pauses) from the saved state. */
    start(novelDir: string): Promise<ReviewStatus>;
    pause(novelDir: string): Promise<ReviewStatus>;
    approve(novelDir: string, candidateId: string, edits?: CandidateEdits): Promise<ReviewStatus>;
    merge(novelDir: string, candidateId: string, intoEntityId: string): Promise<ReviewStatus>;
    discard(novelDir: string, candidateId: string): Promise<ReviewStatus>;
    next(novelDir: string): Promise<ReviewStatus>;
    retry(novelDir: string): Promise<ReviewStatus>;
    summaryDraft(novelDir: string): Promise<string>;
    closeBatch(novelDir: string, input: BatchCloseInput): Promise<ReviewStatus>;
    /** Subscribes to `review:updated`; returns the unsubscribe function. */
    onUpdated(callback: (update: ReviewUpdate) => void): () => void;
  };
}
