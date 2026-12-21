import {
  applySeen,
  approveCandidate,
  batchSummaryResponseSchema,
  BatchSummaryResult,
  buildBatchSummaryPrompt,
  buildExtractionPrompt,
  CandidateEdits,
  BatchCloseInput,
  classifyCandidates,
  discardCandidate,
  ExtractionResult,
  extractionResponseSchema,
  mergeCandidate,
  mergeEntities as mergeRegistryEntities,
  remapBatchEntries,
  runWithFallback,
  scanChunk,
  taskModel,
  toBatchEntry,
  toRunLog,
  type BatchSnapshot,
  type Candidate,
  type ChapterPlan,
  type ChunkRef,
  type EntityRegistry,
  type FallbackOutcome,
  type PlannedBatch,
  type PlannedChunk,
  type ReviewState,
  type RunLog,
  type TaskModel,
} from '@core/index';
import type { GeminiResult } from '@core/index';
import type { GenerateRequest } from '../gemini/client';
import {
  appendRun,
  listBatches,
  listChapters,
  listRuns,
  readBatch,
  readChapter,
  readEntities,
  readProjectConfig,
  readReviewState,
  readStyleGuide,
  writeBatch,
  writeEntities,
  writeReviewState,
} from '../storage';
import type { LoopState, ReviewStatus, Totals } from './types';

export interface EngineDeps {
  /** Folder of the novel (the one that holds `.nexus/`). */
  novelDir: string;
  /** Gemini call; injected so the engine is testable with a fake. */
  generate: <T>(req: GenerateRequest<T>) => Promise<GeminiResult<T>>;
  now?: () => number;
  /** Called after every change the renderer may want to show. */
  onUpdate?: (status: ReviewStatus) => void;
}

export interface ReviewEngine {
  status(): Promise<ReviewStatus>;
  /** Starts the loop at the first open batch, or resumes (un-pauses) from the saved state. */
  start(): Promise<ReviewStatus>;
  /** Stops scheduling new calls; an in-flight one may finish and is stored. */
  pause(): Promise<ReviewStatus>;
  approve(candidateId: string, edits?: CandidateEdits): Promise<ReviewStatus>;
  merge(candidateId: string, intoEntityId: string): Promise<ReviewStatus>;
  discard(candidateId: string): Promise<ReviewStatus>;
  /** Moves to the next chunk (only with no pending candidates), or to `awaiting-close` after the last one. */
  next(): Promise<ReviewStatus>;
  /** Re-runs the current chunk after an error. */
  retry(): Promise<ReviewStatus>;
  /** Small Gemini call that drafts the summary of the batch awaiting close. */
  summaryDraft(): Promise<string>;
  closeBatch(input: BatchCloseInput): Promise<ReviewStatus>;
  /**
   * Stores the run log of a Gemini call made outside the loop (translation) inside the engine queue, so its
   * `runs/NNNN.json` id never collides with the loop's own run logs.
   */
  recordRun(
    result: GeminiResult<unknown>,
    info: {
      chunk: RunLog['chunk'];
      model: string;
      startedAt: string;
      kind: NonNullable<RunLog['kind']>;
    },
  ): Promise<RunLog>;
  /**
   * Applies a change to the entity registry inside the engine queue, so it never interleaves with review actions
   * or pre-extraction writes. The result is validated on write; a throwing `change` stores nothing.
   */
  editEntities(change: (registry: EntityRegistry) => EntityRegistry): Promise<EntityRegistry>;
  /**
   * Human merge of `dropId` into `keepId`: registry, the OPEN batch (closed ones stay frozen, D6) and the
   * `matchedEntityId` of pending and pre-extracted candidates.
   */
  mergeEntity(keepId: string, dropId: string): Promise<EntityRegistry>;
  /** True while a Gemini call (extraction or summary draft) is in flight. */
  isBusy(): boolean;
  /** Resolves when no Gemini call is in flight and the queue is drained (for tests and shutdown). */
  whenIdle(): Promise<void>;
}

const sameChunk = (a: ChunkRef, b: ChunkRef) => a.batchId === b.batchId && a.chunkId === b.chunkId;
const keyOf = (r: ChunkRef) => `${r.batchId}:${r.chunkId}`;
const zero = (): Totals => ({ inputTokens: 0, outputTokens: 0, costUsd: 0, unpricedRuns: 0 });

function sum(runs: readonly RunLog[]): Totals {
  const t = zero();
  for (const r of runs) {
    t.inputTokens += r.inputTokens;
    t.outputTokens += r.outputTokens;
    if (r.costUsd === undefined) t.unpricedRuns += 1;
    else t.costUsd += r.costUsd; // runs of models without a known price add tokens but no cost
  }
  return t;
}

function locate(plan: ChapterPlan, ref: ChunkRef): { batch: PlannedBatch; chunk: PlannedChunk } {
  const batch = plan.batches.find((b) => b.id === ref.batchId);
  const chunk = batch?.chunks.find((c) => c.id === ref.chunkId);
  if (!batch || !chunk) {
    throw new Error(`Chunk ${ref.batchId}.${ref.chunkId} is not in the chapter plan`);
  }
  return { batch, chunk };
}

/** The chunk after `ref` inside the same batch, or null when `ref` is the last one (batches are never crossed). */
function nextInBatch(plan: ChapterPlan, ref: ChunkRef): ChunkRef | null {
  const { batch } = locate(plan, ref);
  const next = batch.chunks.find((c) => c.id === ref.chunkId + 1);
  return next ? { batchId: batch.id, chunkId: next.id } : null;
}

const normalize = (s: ReviewState): LoopState => ({
  ...s,
  phase: s.phase ?? 'idle',
  reviewedCount: s.reviewedCount ?? 0,
});

function withoutError(s: LoopState): LoopState {
  const { error: _error, ...rest } = s;
  void _error;
  return rest;
}

/**
 * Candidates pre-extracted while the previous chunk was in review were classified against an older registry.
 * Re-classifies the ones that came from `newEntities` (new / possible-duplicate) so an entity approved in the
 * meantime does not get created twice. `match` candidates already point at an existing entity.
 */
function reclassify(
  candidates: readonly Candidate[],
  registry: EntityRegistry,
  chunkChapters: number[],
): Candidate[] {
  const fresh = candidates.filter((c) => c.classification !== 'match');
  if (fresh.length === 0) return [...candidates];
  const result = classifyCandidates(
    {
      newEntities: fresh.map((c) => ({
        hangul: c.hangul,
        nameEs: c.nameEs,
        type: c.type,
        ...(c.hangulVariants !== undefined && { hangulVariants: c.hangulVariants }),
        ...(c.fullNameEs !== undefined && { fullNameEs: c.fullNameEs }),
        ...(c.translationType !== undefined && { translationType: c.translationType }),
        role: c.role,
        description: c.description,
        quotes: c.quotes,
      })),
      newVariants: [],
      updatedRoles: [],
    },
    registry,
    { chunkChapters },
  );
  const byId = new Map(result.map((c) => [c.id, c]));
  return candidates.map((c) => (c.classification === 'match' ? c : (byId.get(c.id) ?? c)));
}

/** A request still without model and thinking level: those come from the task's primary or fallback. */
type TaskRequest<T> = Omit<GenerateRequest<T>, 'model' | 'thinkingLevel'>;

interface Prepared {
  request: TaskRequest<ExtractionResult>;
  task: TaskModel;
  chunkInfo: RunLog['chunk'];
  chunkChapters: number[];
}

export function createReviewEngine(deps: EngineDeps): ReviewEngine {
  const { novelDir, generate } = deps;
  const now = deps.now ?? Date.now;

  let state: LoopState | null | undefined; // undefined = not loaded yet
  let runs: RunLog[] | undefined;
  let plan: ChapterPlan | undefined;
  let paused = false;
  let drafting = 0; // summary-draft calls run outside the queue and are not in `inflight`
  const inflight = new Map<string, Promise<void>>();
  const preAttempted = new Set<string>();

  // Every mutation (actions, run logs, registry/state writes, pre-extraction results) goes through one queue.
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn);
    tail = result.catch(() => undefined);
    return result;
  }

  function buildStatus(): ReviewStatus {
    // translation runs belong to the Traducir screen, not to the review loop's footer
    const all = (runs ?? []).filter((r) => r.kind !== 'translation');
    const position = state ? { batchId: state.batchId, chunkId: state.chunkId } : null;
    let chunk: ReviewStatus['chunk'] = null;
    let chunksInBatch = 0;
    let preExtracting = false;
    if (position && plan) {
      const batch = plan.batches.find((b) => b.id === position.batchId);
      const c = batch?.chunks.find((x) => x.id === position.chunkId);
      if (c) chunk = { fromChapter: c.fromChapter, toChapter: c.toChapter };
      chunksInBatch = batch?.chunks.length ?? 0;
      const next = batch?.chunks.find((x) => x.id === position.chunkId + 1);
      preExtracting =
        next !== undefined && inflight.has(keyOf({ batchId: position.batchId, chunkId: next.id }));
    }
    return {
      state: state ?? null,
      paused,
      chunk,
      batchCount: plan?.batches.length ?? 0,
      chunksInBatch,
      pendingCount: state?.candidates.length ?? 0,
      preExtracting,
      model: all.at(-1)?.model ?? null,
      totals: {
        chunk: position ? sum(all.filter((r) => sameChunk(r.chunk, position))) : zero(),
        total: sum(all),
      },
    };
  }

  function notify(): void {
    try {
      deps.onUpdate?.(buildStatus());
    } catch {
      // a broken listener must never break the loop
    }
  }

  async function load(): Promise<void> {
    if (state === undefined) {
      const stored = await readReviewState(novelDir);
      state = stored && normalize(stored);
    } else if (state !== null && (await readReviewState(novelDir)) === null) {
      // `.nexus/` was removed or replaced outside the app: the cache is stale, start over from disk
      state = undefined;
      runs = undefined;
      plan = undefined;
      preAttempted.clear();
      paused = false;
      const stored = await readReviewState(novelDir);
      state = stored && normalize(stored);
    }
    runs ??= await listRuns(novelDir);
    plan ??= await listChapters(novelDir);
  }

  const getPlan = async (): Promise<ChapterPlan> => (plan ??= await listChapters(novelDir));

  /** Reviewing the last chunk of a batch with nothing pending has nothing left to review: it awaits the close. */
  async function settle(s: LoopState): Promise<LoopState> {
    if (s.phase !== 'reviewing' || s.candidates.length > 0) return s;
    if (nextInBatch(await getPlan(), s) !== null) return s;
    return { ...s, phase: 'awaiting-close', preExtracted: null };
  }

  async function setState(next: LoopState): Promise<void> {
    state = normalize(await writeReviewState(novelDir, await settle(next)));
    notify();
  }

  function requireState(): LoopState {
    if (!state) throw new Error('The review loop has not been started');
    return state;
  }

  // ---- extraction -------------------------------------------------------

  async function prepare(ref: ChunkRef): Promise<Prepared> {
    const { chunk } = locate(await getPlan(), ref);
    const chapters = [];
    for (const c of chunk.chapters) {
      chapters.push({ number: c.number, text: await readChapter(novelDir, c.number) });
    }
    const scan = scanChunk(chapters, await readEntities(novelDir));
    const registry = applySeen(await readEntities(novelDir), scan);
    await writeEntities(novelDir, registry);
    const [styleGuide, config, snapshot] = await Promise.all([
      readStyleGuide(novelDir),
      readProjectConfig(novelDir),
      readBatch(novelDir, ref.batchId),
    ]);
    const prompt = buildExtractionPrompt({
      styleGuide,
      registry,
      presentEntityIds: scan.map((h) => h.entityId),
      ...(snapshot && { batchSnapshot: snapshot }),
      chapters,
    });
    return {
      task: taskModel(config, 'extraction'),
      chunkInfo: { ...ref, fromChapter: chunk.fromChapter, toChapter: chunk.toChapter },
      chunkChapters: chunk.chapters.map((c) => c.number),
      request: {
        systemInstruction: prompt.systemInstruction,
        prompt: prompt.userContent,
        responseSchema: extractionResponseSchema,
        zodSchema: ExtractionResult,
      },
    };
  }

  async function logRun(
    result: GeminiResult<unknown>,
    info: { chunk: RunLog['chunk']; model: string; startedAt: string; kind?: RunLog['kind'] },
  ): Promise<RunLog> {
    const { kind, ...rest } = info;
    const { id: _id, ...entry } = toRunLog(result, { id: 1, ...rest });
    void _id;
    runs ??= await listRuns(novelDir);
    const stored = await appendRun(novelDir, { ...entry, ...(kind && { kind }) });
    runs.push(stored);
    return stored;
  }

  /** Every call made (primary and fallback) is a run of its own, with the model that was used. */
  async function logAttempts(
    outcome: FallbackOutcome<unknown>,
    chunk: RunLog['chunk'],
  ): Promise<void> {
    for (const a of outcome.attempts) {
      await logRun(a.result, { chunk, model: a.model, startedAt: a.startedAt });
    }
  }

  /** Applies a finished extraction: current chunk, pre-extracted next chunk, or stale (logged only). */
  async function applyExtraction(
    ref: ChunkRef,
    prepared: Prepared,
    outcome: FallbackOutcome<ExtractionResult>,
  ): Promise<void> {
    await logAttempts(outcome, prepared.chunkInfo);
    const { result } = outcome;
    const s = requireState();
    const isCurrent = sameChunk(s, ref) && s.phase === 'extracting';
    const next = s.phase === 'reviewing' ? nextInBatch(await getPlan(), s) : null;
    const isPre = !isCurrent && next !== null && sameChunk(next, ref) && s.preExtracted === null;
    if (!isCurrent && !isPre) return;

    if (!result.ok) {
      // a failed call is never a partial success; a failed pre-extraction just stays absent
      if (isCurrent) await setState({ ...s, candidates: [], phase: 'error', error: result.error });
      else notify();
      return;
    }
    const candidates = classifyCandidates(result.data, await readEntities(novelDir), {
      chunkChapters: prepared.chunkChapters,
    });
    if (isCurrent) {
      await setState({ ...withoutError(s), candidates, phase: 'reviewing', reviewedCount: 0 });
      await maybeSchedulePre();
    } else {
      await setState({ ...s, preExtracted: { ...ref, candidates } });
    }
  }

  async function failCurrent(ref: ChunkRef, message: string): Promise<void> {
    const s = state;
    if (s && sameChunk(s, ref) && s.phase === 'extracting') {
      await setState({ ...s, candidates: [], phase: 'error', error: message });
    }
  }

  async function runExtraction(ref: ChunkRef): Promise<void> {
    let prepared: Prepared;
    try {
      prepared = await enqueue(() => prepare(ref));
    } catch (e) {
      await enqueue(() => failCurrent(ref, e instanceof Error ? e.message : String(e)));
      return;
    }
    const outcome = await runWithFallback(
      prepared.task,
      (target) => generate({ ...prepared.request, ...target }),
      now,
    );
    try {
      await enqueue(() => applyExtraction(ref, prepared, outcome));
    } catch (e) {
      await enqueue(() => failCurrent(ref, e instanceof Error ? e.message : String(e)));
    }
  }

  /** Starts a background extraction of `ref` unless paused or one is already in flight for that chunk. */
  function launch(ref: ChunkRef): void {
    const key = keyOf(ref);
    if (paused || inflight.has(key)) return;
    const p = runExtraction(ref)
      .catch(() => undefined)
      .finally(() => {
        inflight.delete(key);
        notify();
      });
    inflight.set(key, p);
  }

  /** While the current chunk is in review, extract exactly one next chunk (once per chunk). */
  async function maybeSchedulePre(): Promise<void> {
    const s = state;
    if (paused || !s || s.phase !== 'reviewing' || s.preExtracted !== null) return;
    const next = nextInBatch(await getPlan(), s);
    if (!next || preAttempted.has(keyOf(next)) || inflight.has(keyOf(next))) return;
    preAttempted.add(keyOf(next));
    launch(next);
  }

  // ---- review actions ---------------------------------------------------

  function pending(candidateId: string): { s: LoopState; candidate: Candidate } {
    const s = requireState();
    const candidate =
      s.phase === 'reviewing' ? s.candidates.find((c) => c.id === candidateId) : undefined;
    if (!candidate) throw new Error(`Unknown candidate: ${candidateId}`);
    return { s, candidate };
  }

  async function openSnapshot(batchId: number): Promise<BatchSnapshot> {
    const stored = await readBatch(novelDir, batchId);
    if (stored) {
      if (stored.status === 'closed') throw new Error(`Batch ${batchId} is closed`);
      return stored;
    }
    const batch = (await getPlan()).batches.find((b) => b.id === batchId);
    if (!batch) throw new Error(`Batch ${batchId} is not in the chapter plan`);
    return {
      batchId,
      fromChapter: batch.fromChapter,
      toChapter: batch.toChapter,
      status: 'open',
      summary: '',
      entries: [],
      newEntityIds: [],
    };
  }

  /** Registry, open snapshot and state are written in that order; the candidate leaves the list last. */
  async function resolve(
    s: LoopState,
    candidate: Candidate,
    entityId: string,
    registry: EntityRegistry,
    isNewEntity: boolean,
  ): Promise<ReviewStatus> {
    const snapshot = await openSnapshot(s.batchId);
    const previous = snapshot.entries.find((e) => e.entityId === entityId);
    const entry = toBatchEntry(candidate, entityId, previous);
    await writeEntities(novelDir, registry);
    await writeBatch(novelDir, {
      ...snapshot,
      entries: previous
        ? snapshot.entries.map((e) => (e.entityId === entityId ? entry : e))
        : [...snapshot.entries, entry],
      newEntityIds:
        isNewEntity && !snapshot.newEntityIds.includes(entityId)
          ? [...snapshot.newEntityIds, entityId]
          : snapshot.newEntityIds,
    });
    await setState({
      ...s,
      candidates: discardCandidate(s.candidates, candidate.id),
      reviewedCount: s.reviewedCount + 1,
    });
    return buildStatus();
  }

  async function approveLocked(candidateId: string, rawEdits: unknown): Promise<ReviewStatus> {
    const edits = CandidateEdits.parse(rawEdits ?? {});
    const { s, candidate: stored } = pending(candidateId);
    // The registry may have gained this entity since the candidate was classified (a crash between the registry
    // and state writes, or the Entidades screen): re-classify against the current one so it is not duplicated.
    const registry0 = await readEntities(novelDir);
    const { chunk } = locate(await getPlan(), s);
    const [current = stored] = reclassify(
      [stored],
      registry0,
      chunk.chapters.map((c) => c.number),
    );
    const candidate: Candidate = { ...current, id: stored.id };
    const edited: Candidate = { ...candidate, ...edits };
    const { registry, entityId } = approveCandidate(registry0, edited);
    return resolve(s, edited, entityId, registry, candidate.classification !== 'match');
  }

  async function mergeLocked(candidateId: string, intoEntityId: string): Promise<ReviewStatus> {
    const { s, candidate } = pending(candidateId);
    const registry = mergeCandidate(await readEntities(novelDir), candidate, intoEntityId);
    return resolve(s, candidate, intoEntityId, registry, false);
  }

  async function discardLocked(candidateId: string): Promise<ReviewStatus> {
    const { s } = pending(candidateId);
    await setState({
      ...s,
      candidates: discardCandidate(s.candidates, candidateId),
      reviewedCount: s.reviewedCount + 1,
    });
    return buildStatus();
  }

  // ---- navigation -------------------------------------------------------

  async function startLocked(): Promise<ReviewStatus> {
    await load();
    plan = await listChapters(novelDir);
    paused = false;
    const s = state;
    if (!s) {
      if (plan.batches.length === 0) throw new Error('No chapters found in the novel folder');
      const closed = new Set(
        (await listBatches(novelDir)).filter((b) => b.status === 'closed').map((b) => b.batchId),
      );
      const first = plan.batches.find((b) => !closed.has(b.id));
      const last = plan.batches[plan.batches.length - 1]!;
      const base = { candidates: [], preExtracted: null, reviewedCount: 0 };
      if (!first) {
        await setState({ batchId: last.id, chunkId: last.chunks.length, phase: 'done', ...base });
      } else {
        await setState({ batchId: first.id, chunkId: 1, phase: 'extracting', ...base });
        launch({ batchId: first.id, chunkId: 1 });
      }
    } else if (s.phase === 'idle' || s.phase === 'extracting') {
      // idle, or an extraction interrupted by a restart: run the current chunk again
      if (s.phase === 'idle') await setState({ ...s, phase: 'extracting' });
      launch({ batchId: s.batchId, chunkId: s.chunkId });
    } else if (s.phase === 'reviewing') {
      const settled = await settle(s);
      if (settled !== s) await setState(settled);
      else await maybeSchedulePre();
    }
    notify();
    return buildStatus();
  }

  async function nextLocked(): Promise<ReviewStatus> {
    const s = requireState();
    if (s.phase !== 'reviewing') throw new Error(`Cannot advance while the phase is ${s.phase}`);
    if (s.candidates.length > 0) {
      throw new Error(`${s.candidates.length} pending candidates must be resolved first`);
    }
    const target = nextInBatch(await getPlan(), s);
    if (!target) {
      await setState({ ...s, phase: 'awaiting-close', preExtracted: null });
      return buildStatus();
    }
    const pre = s.preExtracted;
    if (pre && sameChunk(pre, target)) {
      const { chunk } = locate(await getPlan(), target);
      const candidates = reclassify(
        pre.candidates,
        await readEntities(novelDir),
        chunk.chapters.map((c) => c.number),
      );
      await setState({
        ...target,
        candidates,
        preExtracted: null,
        phase: 'reviewing',
        reviewedCount: 0,
      });
      await maybeSchedulePre();
    } else {
      await setState({
        ...target,
        candidates: [],
        preExtracted: null,
        phase: 'extracting',
        reviewedCount: 0,
      });
      // an in-flight pre-extraction of this chunk is reused: its result lands as the current chunk
      launch(target);
    }
    return buildStatus();
  }

  async function retryLocked(): Promise<ReviewStatus> {
    const s = requireState();
    if (s.phase !== 'error') throw new Error('Nothing to retry: the loop is not in error');
    await setState({ ...withoutError(s), phase: 'extracting' });
    launch({ batchId: s.batchId, chunkId: s.chunkId });
    return buildStatus();
  }

  // ---- close batch ------------------------------------------------------

  function requireAwaitingClose(): LoopState {
    const s = requireState();
    if (s.phase !== 'awaiting-close') {
      throw new Error(`The batch cannot be closed: phase is ${s.phase}, expected awaiting-close`);
    }
    return s;
  }

  async function prepareSummary() {
    const s = requireAwaitingClose();
    // already closed by an attempt that crashed before the state was saved: nothing to draft, closeBatch advances
    const stored = await readBatch(novelDir, s.batchId);
    if (stored?.status === 'closed') return { alreadyClosed: stored.summary };
    const batch = await openSnapshot(s.batchId);
    const [styleGuide, config, previous] = await Promise.all([
      readStyleGuide(novelDir),
      readProjectConfig(novelDir),
      s.batchId > 1 ? readBatch(novelDir, s.batchId - 1) : null,
    ]);
    const prompt = buildBatchSummaryPrompt({
      styleGuide,
      registry: await readEntities(novelDir),
      batch,
      ...(previous?.summary && { previousSummary: previous.summary }),
    });
    return {
      alreadyClosed: undefined,
      task: taskModel(config, 'extraction'),
      chunkInfo: {
        batchId: s.batchId,
        chunkId: s.chunkId,
        fromChapter: batch.fromChapter,
        toChapter: batch.toChapter,
      },
      request: {
        systemInstruction: prompt.systemInstruction,
        prompt: prompt.userContent,
        responseSchema: batchSummaryResponseSchema,
        zodSchema: BatchSummaryResult,
      } satisfies TaskRequest<BatchSummaryResult>,
    };
  }

  async function closeLocked(input: BatchCloseInput): Promise<ReviewStatus> {
    const s = requireAwaitingClose();
    const stored = await readBatch(novelDir, s.batchId);
    // already closed by an earlier attempt that crashed before the state was saved: only advance
    if (stored?.status !== 'closed') {
      const snapshot = await openSnapshot(s.batchId);
      const edits = new Map(input.roles.map((r) => [r.entityId, r]));
      for (const id of edits.keys()) {
        if (!snapshot.entries.some((e) => e.entityId === id)) {
          throw new Error(`Unknown entity in batch ${s.batchId}: ${id}`);
        }
      }
      await writeBatch(novelDir, {
        ...snapshot,
        status: 'closed',
        summary: input.summary,
        entries: snapshot.entries.map((e) => {
          const edit = edits.get(e.entityId);
          return edit ? { ...e, role: edit.role, description: edit.description } : e;
        }),
      });
    }
    const nextBatch = (await getPlan()).batches.find((b) => b.id === s.batchId + 1);
    const base = { candidates: [], preExtracted: null, reviewedCount: 0 };
    if (!nextBatch) {
      await setState({ ...withoutError(s), ...base, phase: 'done' });
    } else {
      await setState({ batchId: nextBatch.id, chunkId: 1, phase: 'extracting', ...base });
      launch({ batchId: nextBatch.id, chunkId: 1 });
    }
    return buildStatus();
  }

  // ---- entity edits (renderer) ------------------------------------------

  async function editEntitiesLocked(
    change: (registry: EntityRegistry) => EntityRegistry,
  ): Promise<EntityRegistry> {
    const registry = await writeEntities(novelDir, change(await readEntities(novelDir)));
    notify();
    return registry;
  }

  /** Batches and state first, registry last: a crash midway leaves both ids valid and the merge can be repeated. */
  async function mergeEntityLocked(keepId: string, dropId: string): Promise<EntityRegistry> {
    const { registry, remap } = mergeRegistryEntities(await readEntities(novelDir), keepId, dropId);
    for (const batch of await listBatches(novelDir)) {
      const mentionsDrop =
        batch.entries.some((e) => e.entityId === dropId) || batch.newEntityIds.includes(dropId);
      if (batch.status === 'open' && mentionsDrop) {
        await writeBatch(novelDir, remapBatchEntries(batch, remap));
      }
    }
    const s = state;
    if (s) {
      const point = (cs: Candidate[]) =>
        cs.map((c) => (c.matchedEntityId === dropId ? { ...c, matchedEntityId: keepId } : c));
      const touched = (cs: readonly Candidate[]) => cs.some((c) => c.matchedEntityId === dropId);
      if (touched(s.candidates) || (s.preExtracted && touched(s.preExtracted.candidates))) {
        await setState({
          ...s,
          candidates: point(s.candidates),
          preExtracted: s.preExtracted && {
            ...s.preExtracted,
            candidates: point(s.preExtracted.candidates),
          },
        });
      }
    }
    const stored = await writeEntities(novelDir, registry);
    notify();
    return stored;
  }

  // ---- public API -------------------------------------------------------

  const act = <T>(fn: () => Promise<T>): Promise<T> =>
    enqueue(async () => {
      await load();
      return fn();
    });

  return {
    status: () => act(async () => buildStatus()),
    start: () => enqueue(startLocked),
    pause: () =>
      act(async () => {
        paused = true;
        notify();
        return buildStatus();
      }),
    approve: (candidateId, edits) => act(() => approveLocked(candidateId, edits)),
    merge: (candidateId, intoEntityId) => act(() => mergeLocked(candidateId, intoEntityId)),
    discard: (candidateId) => act(() => discardLocked(candidateId)),
    next: () => act(nextLocked),
    retry: () => act(retryLocked),
    async summaryDraft() {
      const prepared = await act(prepareSummary);
      if (prepared.alreadyClosed !== undefined) return prepared.alreadyClosed;
      let outcome: FallbackOutcome<BatchSummaryResult>;
      drafting++;
      try {
        outcome = await runWithFallback(
          prepared.task,
          (target) => generate({ ...prepared.request, ...target }),
          now,
        );
      } finally {
        drafting--;
      }
      await enqueue(async () => {
        await logAttempts(outcome, prepared.chunkInfo);
        notify();
      });
      if (!outcome.result.ok) throw new Error(outcome.result.error);
      return outcome.result.data.summary;
    },
    closeBatch: (input) => act(() => closeLocked(BatchCloseInput.parse(input))),
    recordRun: (result, info) =>
      enqueue(async () => {
        const stored = await logRun(result, info);
        notify();
        return stored;
      }),
    editEntities: (change) => act(() => editEntitiesLocked(change)),
    mergeEntity: (keepId, dropId) => act(() => mergeEntityLocked(keepId, dropId)),
    isBusy: () => inflight.size > 0 || drafting > 0,
    async whenIdle() {
      for (;;) {
        const pendingCalls = [...inflight.values()];
        if (pendingCalls.length === 0) {
          await tail;
          if (inflight.size === 0) return;
          continue;
        }
        await Promise.all(pendingCalls);
      }
    },
  };
}
