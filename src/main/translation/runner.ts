import { access, readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  buildTranslationPrompt,
  glossaryForChapter,
  inferSpanishTitle,
  parseChapterNumber,
  cleanArcTitle,
  parseKoreanArc,
  parseSpanishFileName,
  pickStyleExamples,
  runWithFallback,
  seedArcTitles,
  tailOf,
  taskModel,
  translationFileName,
  translationHeader,
  TranslationConfig,
  TranslationResult,
  translationResponseSchema,
  type ChapterPlan,
  type GeminiResult,
  type PlannedBatch,
  type PlannedChunk,
  type RunLog,
} from '@core/index';
import type { GenerateRequest } from '../gemini/client';
import type {
  TranslationConfigInUse,
  TranslationSkipReason,
  TranslationStartResult,
  TranslationStatus,
  Totals,
} from '../engine/types';
import {
  isNotFound,
  listBatches,
  listChapters,
  listRuns,
  readArcTitles,
  readChapter,
  readEntities,
  readProjectConfig,
  readStyleGuide,
  writeArcTitles,
  writeFileNew,
  writeProjectConfig,
} from '../storage';

export interface TranslationDeps {
  /** Folder of the novel (the one that holds `.nexus/`). */
  novelDir: string;
  /** Gemini call; injected so the runner is testable with a fake. */
  generate: <T>(req: GenerateRequest<T>) => Promise<GeminiResult<T>>;
  /** Stores a run log through the review engine's queue, so ids never collide with the loop's. */
  recordRun: (
    result: GeminiResult<unknown>,
    info: { chunk: RunLog['chunk']; model: string; startedAt: string; kind: 'translation' },
  ) => Promise<RunLog>;
  now?: () => number;
  /** Called after every change the renderer may want to show. */
  onUpdate?: (status: TranslationStatus) => void;
}

export interface TranslationRunner {
  status(): Promise<TranslationStatus>;
  /** Queues the chapters that can be translated (closed batch, no translation yet) and starts working. */
  start(chapters: readonly number[]): Promise<TranslationStartResult>;
  /** Stops scheduling new chapters; the in-flight call finishes. */
  pause(): Promise<TranslationStatus>;
  resume(): Promise<TranslationStatus>;
  /** Clears the queue; the in-flight call finishes. */
  cancel(): Promise<TranslationStatus>;
  /** Saved text of a chapter, or null when it has no translation. */
  readTranslation(chapter: number): Promise<string | null>;
  setConfig(partial: Partial<TranslationConfig>): Promise<TranslationStatus>;
  /** True while a chapter is being translated (a Gemini call may be in flight). */
  isBusy(): boolean;
  /** Resolves when the queue is drained or paused and nothing is in flight (for tests and shutdown). */
  whenIdle(): Promise<void>;
}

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

async function listTxt(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isFile() && /\.txt$/i.test(e.name))
      .map((e) => e.name);
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

async function dirExists(dir: string): Promise<boolean> {
  try {
    await access(dir);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

const readText = async (path: string): Promise<string> =>
  (await readFile(path, 'utf8')).replace(/^\uFEFF/, '');

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createTranslationRunner(deps: TranslationDeps): TranslationRunner {
  const { novelDir, generate } = deps;
  const now = deps.now ?? Date.now;

  let paused = false;
  let current: number | null = null;
  let queue: number[] = [];
  const done: number[] = [];
  let failed: { chapter: number; error: string }[] = [];
  let loop: Promise<void> | null = null;
  let runs: RunLog[] | undefined;

  // ---- folders and settings ----------------------------------------------

  async function settings() {
    const config = (await readProjectConfig(novelDir)).translation;
    const outputDir = config?.outputDir ?? 'TRANSLATED_ES';
    const sibling = `${resolve(novelDir)} Translated`;
    const englishDir = config?.englishDir
      ? resolve(novelDir, config.englishDir)
      : (await dirExists(sibling))
        ? sibling
        : null;
    return {
      spanishTitle: config?.spanishTitle,
      outputDir,
      outputPath: join(novelDir, outputDir),
      englishDir,
    };
  }

  /** Existing translations by chapter number (first file wins). */
  async function translations(outputPath: string): Promise<Map<number, string>> {
    const found = new Map<number, string>();
    for (const name of (await listTxt(outputPath)).sort()) {
      const parsed = parseSpanishFileName(name);
      if (parsed && !found.has(parsed.chapter)) found.set(parsed.chapter, name);
    }
    return found;
  }

  function locate(plan: ChapterPlan, chapter: number) {
    let batch: PlannedBatch | undefined;
    let chunk: PlannedChunk | undefined;
    for (const b of plan.batches) {
      const c = b.chunks.find((x) => x.chapters.some((p) => p.number === chapter));
      if (c) {
        batch = b;
        chunk = c;
        break;
      }
    }
    return batch && chunk ? { batch, chunk } : null;
  }

  async function status(): Promise<TranslationStatus> {
    const [cfg, plan, batches] = await Promise.all([
      settings(),
      listChapters(novelDir),
      listBatches(novelDir),
    ]);
    const files = await translations(cfg.outputPath);
    const closed = new Set(batches.filter((b) => b.status === 'closed').map((b) => b.batchId));
    const config: TranslationConfigInUse = {
      spanishTitle: cfg.spanishTitle ?? inferSpanishTitle(await listTxt(cfg.outputPath)),
      outputDir: cfg.outputDir,
      englishDir: cfg.englishDir,
    };
    runs ??= (await listRuns(novelDir)).filter((r) => r.kind === 'translation');
    const last = runs[runs.length - 1];
    return {
      config,
      model: last?.model ?? null,
      chapters: plan.batches.flatMap((b) =>
        b.chunks.flatMap((c) =>
          c.chapters.map((p) => {
            const translatedFile = files.get(p.number);
            return {
              number: p.number,
              batchId: b.id,
              batchClosed: closed.has(b.id),
              ...(translatedFile !== undefined && { translatedFile }),
            };
          }),
        ),
      ),
      runner: {
        running: loop !== null,
        paused,
        current,
        queue: [...queue],
        done: [...done],
        failed: failed.map((f) => ({ ...f })),
      },
      totals: {
        total: sum(runs),
        lastChapter: last
          ? sum(runs.filter((r) => r.chunk.fromChapter === last.chunk.fromChapter))
          : null,
      },
    };
  }

  function notify(): void {
    if (!deps.onUpdate) return;
    status().then(
      (s) => {
        try {
          deps.onUpdate?.(s);
        } catch {
          // a broken listener must never break the runner
        }
      },
      () => undefined,
    );
  }

  // ---- one chapter -------------------------------------------------------

  async function translateOne(chapter: number): Promise<void> {
    const [cfg, plan, config, registry, batches, styleGuide] = await Promise.all([
      settings(),
      listChapters(novelDir),
      readProjectConfig(novelDir),
      readEntities(novelDir),
      listBatches(novelDir),
      readStyleGuide(novelDir),
    ]);
    const where = locate(plan, chapter);
    const planned = where?.chunk.chapters.find((p) => p.number === chapter);
    if (!where || !planned) throw new Error(`Chapter ${chapter} is not in the chapter plan`);
    if (batches.find((b) => b.batchId === where.batch.id)?.status !== 'closed') {
      throw new Error(`Batch ${where.batch.id} is not closed`);
    }

    const existing = await translations(cfg.outputPath);
    if (existing.has(chapter)) throw new Error(`Chapter ${chapter} already has a translation`);
    const title = cfg.spanishTitle ?? inferSpanishTitle(await listTxt(cfg.outputPath));
    if (!title) throw new Error(MISSING_TITLE);

    const arcInfo = parseKoreanArc(planned.filename);
    const arcKo = arcInfo?.arcKo ?? '';
    const part = arcInfo?.part;
    let arcs = await readArcTitles(novelDir);
    if (!arcs) {
      const seeded = seedArcTitles(
        plan.chapters.map((c) => c.filename),
        [...existing.values()],
      );
      arcs = await writeArcTitles(novelDir, { version: 1, arcs: seeded.arcs });
    }
    const arcEs = arcs.arcs[arcKo];

    const korean = await readChapter(novelDir, chapter);
    let english: string | undefined;
    if (cfg.englishDir) {
      const name = (await listTxt(cfg.englishDir))
        .sort()
        .find((n) => parseChapterNumber(n) === chapter);
      if (name) english = await readText(join(cfg.englishDir, name));
    }

    const nearest = (pick: (n: number) => boolean, order: (a: number, b: number) => number) =>
      [...existing.keys()].filter(pick).sort(order).slice(0, 2);
    const sampleNumbers = [
      ...nearest(
        (n) => n < chapter,
        (a, b) => b - a,
      ),
      ...nearest(
        (n) => n > chapter,
        (a, b) => a - b,
      ),
    ];
    const samples = await Promise.all(
      sampleNumbers.map(async (n) => ({
        chapter: n,
        text: await readText(join(cfg.outputPath, existing.get(n)!)),
      })),
    );
    const before = plan.chapters.filter((c) => c.number < chapter).pop();
    const previousFile = before === undefined ? undefined : existing.get(before.number);
    const previousTail =
      previousFile === undefined
        ? undefined
        : tailOf(await readText(join(cfg.outputPath, previousFile)));

    const prompt = buildTranslationPrompt({
      styleGuide,
      glossary: glossaryForChapter(registry, batches, where.batch.id),
      chapter: { number: chapter, korean, ...(english !== undefined && { english }) },
      arcKo,
      ...(part !== undefined && { part }),
      ...(arcEs !== undefined && { arcEs }),
      ...(previousTail && { previousTail }),
      examples: pickStyleExamples(samples, chapter),
    });

    const outcome = await runWithFallback(
      taskModel(config, 'translation'),
      (target) =>
        generate({
          ...target,
          systemInstruction: prompt.systemInstruction,
          prompt: prompt.userContent,
          responseSchema: translationResponseSchema,
          zodSchema: TranslationResult,
        } satisfies GenerateRequest<TranslationResult>),
      now,
    );
    // every call made (primary and fallback) is a run of its own, with the model that was used
    for (const a of outcome.attempts) {
      const stored = await deps.recordRun(a.result, {
        chunk: {
          batchId: where.batch.id,
          chunkId: where.chunk.id,
          fromChapter: chapter,
          toChapter: chapter,
        },
        model: a.model,
        startedAt: a.startedAt,
        kind: 'translation',
      });
      (runs ??= []).push(stored);
    }
    const { result } = outcome;
    if (!result.ok) throw new Error(result.error);

    // the app's arc title wins over the model's
    const finalArc = arcEs ?? cleanArcTitle(result.data.arcTitleEs, arcKo || `Capítulo ${chapter}`);
    const target = join(
      cfg.outputPath,
      translationFileName({ title, arcEs: finalArc, ...(part !== undefined && { part }), chapter }),
    );
    const meanwhile = (await translations(cfg.outputPath)).get(chapter);
    if (meanwhile !== undefined) {
      throw new Error(`Chapter ${chapter} got a translation while translating: ${meanwhile}`);
    }
    const text = `${translationHeader(chapter, finalArc, part)}\n\n${result.data.body.trim()}\n`;
    await writeFileNew(target, text);
    if (arcEs === undefined && arcKo !== '') {
      await writeArcTitles(novelDir, {
        version: 1,
        arcs: { ...arcs.arcs, [arcKo]: finalArc },
      });
    }
  }

  // ---- queue -------------------------------------------------------------

  async function work(): Promise<void> {
    try {
      while (queue.length > 0 && !paused) {
        const chapter = queue.shift()!;
        current = chapter;
        notify();
        try {
          await translateOne(chapter);
          done.push(chapter);
        } catch (e) {
          failed = [
            ...failed.filter((f) => f.chapter !== chapter),
            { chapter, error: errorMessage(e) },
          ];
        }
        current = null;
        notify();
      }
    } finally {
      current = null;
      loop = null;
      notify();
    }
  }

  function launch(): void {
    if (loop === null && !paused && queue.length > 0) loop = work();
  }

  async function start(chapters: readonly number[]): Promise<TranslationStartResult> {
    const [cfg, plan, batches] = await Promise.all([
      settings(),
      listChapters(novelDir),
      listBatches(novelDir),
    ]);
    const files = await translations(cfg.outputPath);
    if (!(cfg.spanishTitle ?? inferSpanishTitle(await listTxt(cfg.outputPath)))) {
      throw new Error(MISSING_TITLE);
    }
    const closed = new Set(batches.filter((b) => b.status === 'closed').map((b) => b.batchId));
    const queued: number[] = [];
    const skipped: TranslationStartResult['skipped'] = [];
    for (const chapter of chapters) {
      const where = locate(plan, chapter);
      let reason: TranslationSkipReason | null = null;
      if (!where) reason = 'unknown-chapter';
      else if (!closed.has(where.batch.id)) reason = 'batch-open';
      else if (files.has(chapter)) reason = 'already-translated';
      else if (queue.includes(chapter) || current === chapter || queued.includes(chapter)) {
        reason = 'already-queued';
      }
      if (reason) skipped.push({ chapter, reason });
      else queued.push(chapter);
    }
    queue.push(...queued);
    if (queued.length > 0) {
      failed = failed.filter((f) => !queued.includes(f.chapter));
      paused = false;
      launch();
      notify();
    }
    return { queued, skipped, status: await status() };
  }

  return {
    status,
    start,
    async pause() {
      paused = true;
      notify();
      return status();
    },
    async resume() {
      paused = false;
      launch();
      notify();
      return status();
    },
    async cancel() {
      queue = [];
      paused = false;
      notify();
      return status();
    },
    async readTranslation(chapter) {
      const { outputPath } = await settings();
      const name = (await translations(outputPath)).get(chapter);
      return name === undefined ? null : readText(join(outputPath, name));
    },
    async setConfig(partial) {
      const stored = await readProjectConfig(novelDir);
      const merged = TranslationConfig.parse({ ...(stored.translation ?? {}), ...partial });
      await writeProjectConfig(novelDir, { ...stored, translation: merged });
      notify();
      return status();
    },
    isBusy: () => loop !== null,
    async whenIdle() {
      while (loop !== null) await loop;
    },
  };
}

const MISSING_TITLE =
  'Falta el título de la novela en español: configúralo en Traducir (no hay traducciones previas de las que inferirlo).';
