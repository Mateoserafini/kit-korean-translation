import type {
  BatchSnapshot,
  ChapterPlan,
  EntityRegistry,
  ProjectConfig,
  ReviewState,
  RunLog,
  BatchCloseInput,
  CandidateEdits,
  EntityStatus,
  ExportScope,
  Glossary,
  ListModelsResult,
  TranslationConfig,
} from '@core/index';
import type {
  ReviewStatus,
  ReviewUpdate,
  TranslationStartResult,
  TranslationStatus,
  TranslationUpdate,
} from '../main/engine/types';

export type {
  ReviewStatus,
  ReviewUpdate,
  TranslationChapterInfo,
  TranslationConfigInUse,
  TranslationRunnerState,
  TranslationSkipReason,
  TranslationStartResult,
  TranslationStatus,
  TranslationUpdate,
} from '../main/engine/types';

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
    /** Read-only: writes to entities, batches and the review state go through `entities.*` and `review.*` (engine queue). */
    getEntities(novelDir: string): Promise<EntityRegistry>;
    listBatches(novelDir: string): Promise<BatchSnapshot[]>;
    getBatch(novelDir: string, batchId: number): Promise<BatchSnapshot | null>;
    getReviewState(novelDir: string): Promise<ReviewState | null>;
    listRuns(novelDir: string): Promise<RunLog[]>;
    listChapters(novelDir: string): Promise<ChapterPlan>;
    readChapter(novelDir: string, chapter: number): Promise<string>;
    /**
     * Starts the novel over: moves `.nexus/` and the translations folder to `.kit-backups/<date>/` (nothing is
     * deleted) and recreates a fresh `.nexus/`. Fails while a Gemini call is in flight.
     */
    reset(
      novelDir: string,
    ): Promise<{ backupDir: string; moved: string[]; settings: 'kept' | 'defaults' }>;
  };
  gemini: {
    hasKey(): Promise<boolean>;
    /** The key travels renderer -> main only; it is stored with `safeStorage` and never sent back. */
    saveKey(key: string): Promise<void>;
    clearKey(): Promise<void>;
    /** Models the stored key can call with `generateContent`; a Spanish error message when there is no key or the call fails. */
    listModels(): Promise<ListModelsResult>;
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
  /** Entity edits run inside the engine queue (never race the loop) and push `review:updated`. Each resolves with the new registry. */
  entities: {
    /** Global rename; it propagates to closed batches because names are read from the registry (D6). */
    rename(novelDir: string, id: string, nameEs: string): Promise<EntityRegistry>;
    /** Name from `fromBatch` onwards. */
    setOverride(
      novelDir: string,
      id: string,
      fromBatch: number,
      nameEs: string,
    ): Promise<EntityRegistry>;
    removeOverride(novelDir: string, id: string, fromBatch: number): Promise<EntityRegistry>;
    /** Lock / unlock / approve. */
    setStatus(novelDir: string, id: string, status: EntityStatus): Promise<EntityRegistry>;
    /** Merges `dropId` into `keepId`; only the open batch and pending candidates are rewritten. */
    merge(novelDir: string, keepId: string, dropId: string): Promise<EntityRegistry>;
  };
  /** Chapter translation (spec §4b). Actions resolve with the new status; changes are also pushed via `onUpdated`. */
  translation: {
    status(novelDir: string): Promise<TranslationStatus>;
    /** Queues the chapters of closed batches that have no translation; the rest come back as `skipped`. */
    start(novelDir: string, chapters: number[]): Promise<TranslationStartResult>;
    /** An in-flight chapter finishes before the pause takes effect. */
    pause(novelDir: string): Promise<TranslationStatus>;
    resume(novelDir: string): Promise<TranslationStatus>;
    cancel(novelDir: string): Promise<TranslationStatus>;
    /** Saved translation of a chapter, or null when it has none. */
    read(novelDir: string, chapter: number): Promise<string | null>;
    setConfig(novelDir: string, config: Partial<TranslationConfig>): Promise<TranslationStatus>;
    /** Subscribes to `translation:updated`; returns the unsubscribe function. */
    onUpdated(callback: (update: TranslationUpdate) => void): () => void;
  };
  export: {
    /** Glossary as of the scope, for the Exportar screen. */
    preview(novelDir: string, scope: ExportScope): Promise<Glossary>;
    /** Asks where to save; resolves with the written path, or null when cancelled. */
    save(novelDir: string, scope: ExportScope, format: 'json' | 'md'): Promise<string | null>;
  };
}
