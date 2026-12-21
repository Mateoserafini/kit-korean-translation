import { z } from 'zod';

export const DEFAULT_MODEL = 'gemini-4-hydrogen';

export const EntityType = z.enum(['character', 'skill', 'place', 'term']);
export type EntityType = z.infer<typeof EntityType>;

export const TranslationType = z.enum(['english', 'spanish']);
export type TranslationType = z.infer<typeof TranslationType>;

export const EntityStatus = z.enum(['pending', 'approved', 'locked']);
export type EntityStatus = z.infer<typeof EntityStatus>;

/** A plain folder name inside the novel folder: no separators, no drive, no `.`/`..`. */
const FolderName = z
  .string()
  .min(1)
  .refine(
    (v) =>
      !v.startsWith('.') &&
      !/[. ]$/.test(v) &&
      // eslint-disable-next-line no-control-regex
      !/[\\/:*?"<>|\u0000-\u001f]/.test(v) &&
      !/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(v),
    { message: 'Must be a plain folder name' },
  );

export const ThinkingLevel = z.enum(['minimal', 'low', 'medium', 'high', 'xhigh']);
export type ThinkingLevel = z.infer<typeof ThinkingLevel>;

/** Model of one task (extraction or translation): the primary, an optional fallback and the thinking level. */
export const TaskModel = z.object({
  model: z.string().min(1),
  fallback: z.string().min(1).optional(),
  thinkingLevel: ThinkingLevel.optional(),
});
export type TaskModel = z.infer<typeof TaskModel>;

/** Translation settings of a novel (spec §4b). */
export const TranslationConfig = z.object({
  /** Title used in output file names; inferred from existing translations when absent. */
  spanishTitle: z.string().trim().min(1).optional(),
  /** Folder inside the novel folder where translations are written. */
  outputDir: FolderName.default('TRANSLATED_ES'),
  /** Folder with the English reference chapters; defaults to the sibling `<novel folder> Translated`. */
  englishDir: z.string().min(1).optional(),
});
export type TranslationConfig = z.infer<typeof TranslationConfig>;

/** project.json. The chapter number always comes from `Chapter - N - ...`, so it is not configurable. */
export const ProjectConfig = z.object({
  /** Legacy single model: the model of both tasks until `models` says otherwise. */
  model: z.string().min(1).default(DEFAULT_MODEL),
  /** Optional so project.json files written before per-task models still parse. */
  models: z
    .object({ extraction: TaskModel.optional(), translation: TaskModel.optional() })
    .optional(),
  chunkSize: z.number().int().positive().default(5),
  batchSize: z.number().int().positive().default(25),
  /** Optional so project.json files written before translation existed still parse. */
  translation: TranslationConfig.optional(),
});
export type ProjectConfig = z.infer<typeof ProjectConfig>;

export const NameOverride = z.object({
  fromBatch: z.number().int().positive(),
  nameEs: z.string().min(1),
});
export type NameOverride = z.infer<typeof NameOverride>;

/** Entity of entities.json (spec §2.1). Identity is global; role/description live in batch snapshots. */
export const Entity = z.object({
  id: z.string().min(1),
  type: EntityType,
  hangul: z.string().min(1),
  hangulVariants: z.array(z.string()).default([]),
  nameEs: z.string().min(1),
  nameOverrides: z.array(NameOverride).default([]),
  fullNameEs: z.string().optional(),
  translationType: TranslationType.optional(),
  firstSeenChapter: z.number().int().nonnegative(),
  chaptersSeen: z.array(z.number().int().nonnegative()).default([]),
  status: EntityStatus,
});
export type Entity = z.infer<typeof Entity>;

export const EntityRegistry = z.object({
  version: z.literal(1),
  entities: z.array(Entity),
});
export type EntityRegistry = z.infer<typeof EntityRegistry>;

export const BatchStatus = z.enum(['open', 'closed']);
export type BatchStatus = z.infer<typeof BatchStatus>;

export const BatchEntry = z.object({
  entityId: z.string().min(1),
  role: z.string(),
  description: z.string(),
  state: z.string(),
});
export type BatchEntry = z.infer<typeof BatchEntry>;

/** batch_NN.json (spec §2.2). */
export const BatchSnapshot = z.object({
  batchId: z.number().int().positive(),
  fromChapter: z.number().int().nonnegative(),
  toChapter: z.number().int().nonnegative(),
  status: BatchStatus,
  summary: z.string(),
  entries: z.array(BatchEntry),
  newEntityIds: z.array(z.string()),
});
export type BatchSnapshot = z.infer<typeof BatchSnapshot>;

/** Korean quote of an appearance. */
export const Quote = z.object({
  chapter: z.number().int().nonnegative(),
  text: z.string().min(1),
});
export type Quote = z.infer<typeof Quote>;

export const Classification = z.enum(['match', 'possible-duplicate', 'new']);
export type Classification = z.infer<typeof Classification>;

/** Candidate awaiting review in the loop. */
export const Candidate = z.object({
  id: z.string().min(1),
  hangul: z.string().min(1),
  nameEs: z.string().min(1),
  type: EntityType,
  /** Other hangul forms of a new entity (e.g. with surname). Optional so stored review-state files still parse. */
  hangulVariants: z.array(z.string()).optional(),
  fullNameEs: z.string().optional(),
  translationType: TranslationType.optional(),
  role: z.string(),
  description: z.string(),
  quotes: z.array(Quote),
  classification: Classification,
  matchedEntityId: z.string().optional(),
});
export type Candidate = z.infer<typeof Candidate>;

/** A chunk is identified by its batch and its 1-based position inside the batch. */
export const ChunkRef = z.object({
  batchId: z.number().int().positive(),
  chunkId: z.number().int().positive(),
});
export type ChunkRef = z.infer<typeof ChunkRef>;

export const PreExtractedChunk = ChunkRef.extend({ candidates: z.array(Candidate) });
export type PreExtractedChunk = z.infer<typeof PreExtractedChunk>;

/** review-state.json: loop position, pending candidates and the pre-extracted next chunk. */
export const ReviewPhase = z.enum([
  'idle',
  'extracting',
  'reviewing',
  'awaiting-close',
  'done',
  'error',
]);
export type ReviewPhase = z.infer<typeof ReviewPhase>;

export const ReviewState = ChunkRef.extend({
  candidates: z.array(Candidate),
  preExtracted: PreExtractedChunk.nullable(),
  /** Optional so files written before the loop engine stay readable; the engine reads absent as `idle` / 0. */
  phase: ReviewPhase.optional(),
  error: z.string().optional(),
  /** Candidates already resolved (approved, merged or discarded) in the current chunk. */
  reviewedCount: z.number().int().nonnegative().optional(),
});
export type ReviewState = z.infer<typeof ReviewState>;

/** runs/NNNN.json: one Gemini call (spec §3.4). */
export const RunLog = z.object({
  id: z.number().int().positive(),
  chunk: ChunkRef.extend({
    fromChapter: z.number().int().nonnegative(),
    toChapter: z.number().int().nonnegative(),
  }),
  model: z.string().min(1),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  /** Absent when the model has no known price: tokens are kept, the cost is never guessed. */
  costUsd: z.number().nonnegative().optional(),
  finishReason: z.string(),
  error: z.string().optional(),
  /** Optional so older run logs still parse; absent means extraction or summary. */
  kind: z.enum(['extraction', 'summary', 'translation']).optional(),
  startedAt: z.string(),
  durationMs: z.number().nonnegative(),
});
export type RunLog = z.infer<typeof RunLog>;

const quotes = z.array(Quote).min(1);

/** Gemini output (spec §3.3): only news, each appearance with a Korean quote. */
export const ExtractionResult = z.object({
  newEntities: z.array(
    z.object({
      hangul: z.string().min(1),
      nameEs: z.string().min(1),
      type: EntityType,
      hangulVariants: z.array(z.string()).optional(),
      fullNameEs: z.string().optional(),
      translationType: TranslationType.optional(),
      role: z.string(),
      description: z.string(),
      quotes,
    }),
  ),
  newVariants: z.array(
    z.object({
      hangul: z.string().min(1),
      variant: z.string().min(1),
      quote: Quote,
    }),
  ),
  updatedRoles: z.array(
    z.object({
      hangul: z.string().min(1),
      role: z.string(),
      description: z.string(),
      quotes,
    }),
  ),
});
export type ExtractionResult = z.infer<typeof ExtractionResult>;

const str = { type: 'string' } as const;
const quoteSchema = {
  type: 'object',
  properties: { chapter: { type: 'integer' }, text: str },
  required: ['chapter', 'text'],
} as const;
const quotesSchema = { type: 'array', items: quoteSchema } as const;

/** Gemini `responseSchema` (OpenAPI subset) matching {@link ExtractionResult}. */
export const extractionResponseSchema = {
  type: 'object',
  properties: {
    newEntities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          hangul: str,
          nameEs: str,
          type: { type: 'string', enum: EntityType.options },
          hangulVariants: { type: 'array', items: str },
          fullNameEs: str,
          translationType: { type: 'string', enum: TranslationType.options },
          role: str,
          description: str,
          quotes: quotesSchema,
        },
        required: ['hangul', 'nameEs', 'type', 'role', 'description', 'quotes'],
      },
    },
    newVariants: {
      type: 'array',
      items: {
        type: 'object',
        properties: { hangul: str, variant: str, quote: quoteSchema },
        required: ['hangul', 'variant', 'quote'],
      },
    },
    updatedRoles: {
      type: 'array',
      items: {
        type: 'object',
        properties: { hangul: str, role: str, description: str, quotes: quotesSchema },
        required: ['hangul', 'role', 'description', 'quotes'],
      },
    },
  },
  required: ['newEntities', 'newVariants', 'updatedRoles'],
} as const;

/** Gemini output of the batch summary call (spec §4). */
export const BatchSummaryResult = z.object({ summary: z.string().min(1) });
export type BatchSummaryResult = z.infer<typeof BatchSummaryResult>;

export const batchSummaryResponseSchema = {
  type: 'object',
  properties: { summary: str },
  required: ['summary'],
} as const;

/** Edits the reviewer may apply to a candidate before approving it. */
export const CandidateEdits = z
  .object({
    nameEs: z.string().min(1),
    fullNameEs: z.string().min(1),
    type: EntityType,
    translationType: TranslationType,
    role: z.string(),
    description: z.string(),
  })
  .partial()
  .strict();
export type CandidateEdits = z.infer<typeof CandidateEdits>;

/** What the user confirms in "Cerrar lote": the summary and the reviewed roles of the batch (spec §4). */
export const BatchCloseInput = z.object({
  summary: z.string(),
  roles: z.array(
    z.object({ entityId: z.string().min(1), role: z.string(), description: z.string() }),
  ),
});
export type BatchCloseInput = z.infer<typeof BatchCloseInput>;

/** Gemini output of a chapter translation (spec §4b). */
export const TranslationResult = z.object({
  arcTitleEs: z.string().min(1),
  body: z.string().min(1),
});
export type TranslationResult = z.infer<typeof TranslationResult>;

export const translationResponseSchema = {
  type: 'object',
  properties: { arcTitleEs: str, body: str },
  required: ['arcTitleEs', 'body'],
} as const;
