import type {
  BatchSnapshot,
  ChapterPlan,
  EntityRegistry,
  ProjectConfig,
  ReviewState,
  RunLog,
} from '@core/index';

export interface NovelEntry {
  path: string;
  title: string;
  lastOpenedAt: string;
}

/** Typed bridge exposed as `window.api`. Later modules add `gemini` and `review` groups. */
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
}
