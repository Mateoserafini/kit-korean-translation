import { access, mkdir, readdir, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  ArcTitles,
  batchFileName,
  BatchSnapshot,
  DEFAULT_STYLE_GUIDE,
  EntityRegistry,
  planChapters,
  ProjectConfig,
  ReviewState,
  RunLog,
  runFileName,
  TranslationConfig,
  type ChapterPlan,
} from '@core/index';
import { isNotFound, readJsonFile, writeFileAtomic, writeJsonFile } from './fsutil';

export const NEXUS_DIR = '.nexus';

const nexus = (novelDir: string, ...parts: string[]): string => join(novelDir, NEXUS_DIR, ...parts);
const projectPath = (d: string) => nexus(d, 'project.json');
const stylePath = (d: string) => nexus(d, 'style-guide.md');
const entitiesPath = (d: string) => nexus(d, 'entities.json');
const arcsPath = (d: string) => nexus(d, 'arcs.json');
const reviewPath = (d: string) => nexus(d, 'review-state.json');
const batchPath = (d: string, id: number) => nexus(d, 'batches', batchFileName(id));

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

async function required<T>(path: string, value: Promise<T | null>): Promise<T> {
  const result = await value;
  if (result === null) throw new Error(`Missing file ${path}`);
  return result;
}

/** Creates `.nexus/` with defaults. Idempotent: existing files are never overwritten. */
export async function initProject(novelDir: string): Promise<void> {
  await mkdir(nexus(novelDir, 'batches'), { recursive: true });
  await mkdir(nexus(novelDir, 'runs'), { recursive: true });
  if (!(await exists(projectPath(novelDir)))) {
    await writeJsonFile(projectPath(novelDir), ProjectConfig, ProjectConfig.parse({}));
  }
  if (!(await exists(stylePath(novelDir)))) {
    await writeFileAtomic(stylePath(novelDir), DEFAULT_STYLE_GUIDE);
  }
  if (!(await exists(entitiesPath(novelDir)))) {
    await writeJsonFile(entitiesPath(novelDir), EntityRegistry, { version: 1, entities: [] });
  }
}

export const isProjectInitialized = (novelDir: string): Promise<boolean> =>
  exists(projectPath(novelDir));

export const readProjectConfig = (novelDir: string): Promise<ProjectConfig> =>
  required(projectPath(novelDir), readJsonFile(projectPath(novelDir), ProjectConfig));

export const writeProjectConfig = (novelDir: string, config: unknown): Promise<ProjectConfig> =>
  writeJsonFile(projectPath(novelDir), ProjectConfig, config);

export async function readStyleGuide(novelDir: string): Promise<string> {
  try {
    return await readFile(stylePath(novelDir), 'utf8');
  } catch (error) {
    if (isNotFound(error)) throw new Error(`Missing file ${stylePath(novelDir)}`, { cause: error });
    throw error;
  }
}

export async function writeStyleGuide(novelDir: string, text: unknown): Promise<void> {
  const parsed = z.string().safeParse(text);
  if (!parsed.success)
    throw new Error(`Refusing to write invalid content to ${stylePath(novelDir)}`);
  await writeFileAtomic(stylePath(novelDir), parsed.data);
}

export const readEntities = (novelDir: string): Promise<EntityRegistry> =>
  required(entitiesPath(novelDir), readJsonFile(entitiesPath(novelDir), EntityRegistry));

export const writeEntities = (novelDir: string, registry: unknown): Promise<EntityRegistry> =>
  writeJsonFile(entitiesPath(novelDir), EntityRegistry, registry);

/** Spanish arc titles (`arcs.json`), or null when they were never seeded. */
export const readArcTitles = (novelDir: string): Promise<ArcTitles | null> =>
  readJsonFile(arcsPath(novelDir), ArcTitles);

export const writeArcTitles = (novelDir: string, arcs: unknown): Promise<ArcTitles> =>
  writeJsonFile(arcsPath(novelDir), ArcTitles, arcs);

/** Snapshot of a batch, or null when it does not exist yet. */
export const readBatch = (novelDir: string, batchId: number): Promise<BatchSnapshot | null> =>
  readJsonFile(batchPath(novelDir, batchId), BatchSnapshot);

/** Writes a batch snapshot. A stored snapshot with status `closed` is frozen (D6) and is never rewritten. */
export async function writeBatch(novelDir: string, snapshot: unknown): Promise<BatchSnapshot> {
  const parsed = BatchSnapshot.safeParse(snapshot);
  if (!parsed.success) {
    throw new Error(`Refusing to write invalid batch snapshot: ${parsed.error.message}`);
  }
  const path = batchPath(novelDir, parsed.data.batchId);
  const stored = await readJsonFile(path, BatchSnapshot);
  if (stored?.status === 'closed') {
    throw new Error(`Batch ${stored.batchId} is closed and cannot be rewritten: ${path}`);
  }
  return writeJsonFile(path, BatchSnapshot, parsed.data);
}

async function listNames(dir: string, pattern: RegExp): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((n) => pattern.test(n));
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

export async function listBatches(novelDir: string): Promise<BatchSnapshot[]> {
  const names = await listNames(nexus(novelDir, 'batches'), /^batch_\d+\.json$/);
  const ids = names.map((n) => Number(/\d+/.exec(n)![0])).sort((a, b) => a - b);
  const batches: BatchSnapshot[] = [];
  for (const id of ids) {
    const batch = await readBatch(novelDir, id);
    if (batch) batches.push(batch);
  }
  return batches;
}

/** Review loop state, or null when there is none. */
export const readReviewState = (novelDir: string): Promise<ReviewState | null> =>
  readJsonFile(reviewPath(novelDir), ReviewState);

export const writeReviewState = (novelDir: string, state: unknown): Promise<ReviewState> =>
  writeJsonFile(reviewPath(novelDir), ReviewState, state);

export async function listRuns(novelDir: string): Promise<RunLog[]> {
  const names = await listNames(nexus(novelDir, 'runs'), /^\d+\.json$/);
  const ids = names.map((n) => Number(/\d+/.exec(n)![0])).sort((a, b) => a - b);
  const runs: RunLog[] = [];
  for (const id of ids) {
    const run = await readJsonFile(nexus(novelDir, 'runs', runFileName(id)), RunLog);
    if (run) runs.push(run);
  }
  return runs;
}

/** Stores a run log under the next free `NNNN.json` and returns it with its id. */
export async function appendRun(novelDir: string, run: unknown): Promise<RunLog> {
  const input = RunLog.omit({ id: true }).safeParse(run);
  if (!input.success) throw new Error(`Refusing to write invalid run log: ${input.error.message}`);
  const names = await listNames(nexus(novelDir, 'runs'), /^\d+\.json$/);
  const last = names.reduce((max, n) => Math.max(max, Number(/\d+/.exec(n)![0])), 0);
  const id = last + 1;
  return writeJsonFile(nexus(novelDir, 'runs', runFileName(id)), RunLog, { ...input.data, id });
}

async function chapterFilenames(novelDir: string): Promise<string[]> {
  const entries = await readdir(novelDir, { withFileTypes: true });
  return entries.filter((e) => e.isFile() && /\.txt$/i.test(e.name)).map((e) => e.name);
}

/** Chapter plan of the `.txt` files in the novel folder (not recursive). */
export async function listChapters(novelDir: string): Promise<ChapterPlan> {
  const config =
    (await readJsonFile(projectPath(novelDir), ProjectConfig)) ?? ProjectConfig.parse({});
  return planChapters(await chapterFilenames(novelDir), config);
}

/** UTF-8 text of a chapter, without BOM. */
export async function readChapter(novelDir: string, number: number): Promise<string> {
  const plan = await listChapters(novelDir);
  const chapter = plan.chapters.find((c) => c.number === number);
  if (!chapter) throw new Error(`Chapter ${number} not found in ${novelDir}`);
  const text = await readFile(join(novelDir, chapter.filename), 'utf8');
  return text.replace(/^\uFEFF/, '');
}

export const BACKUPS_DIR = '.kit-backups';

export interface ResetOptions {
  /** Translations folder inside the novel folder; defaults to the one in `project.json` (or TRANSLATED_ES). */
  outputDir?: string;
  now?: Date;
  /** Same-volume move; injectable so a failure halfway can be tested. */
  rename?: (from: string, to: string) => Promise<void>;
}

export interface ResetResult {
  backupDir: string;
  /** Names (inside the novel folder) of the folders that were moved into `backupDir`. */
  moved: string[];
  /** `kept`: the previous `project.json` was carried over; `defaults`: it was missing or invalid (it stays in the backup). */
  settings: 'kept' | 'defaults';
}

const pad = (n: number): string => String(n).padStart(2, '0');

function backupStamp(d: Date): string {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${date}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

/** Creates a new folder under `.kit-backups/`; an existing one is never reused (suffix `-2`, `-3`, ...). */
async function createBackupDir(novelDir: string, stamp: string): Promise<string> {
  await mkdir(join(novelDir, BACKUPS_DIR), { recursive: true });
  for (let n = 1; ; n++) {
    const dir = join(novelDir, BACKUPS_DIR, n === 1 ? stamp : `${stamp}-${n}`);
    try {
      await mkdir(dir);
      return dir;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

/** The previous `project.json`, or null when it is missing or invalid (the reset must not crash on it). */
async function readPreviousConfig(novelDir: string): Promise<ProjectConfig | null> {
  try {
    return await readJsonFile(projectPath(novelDir), ProjectConfig);
  } catch {
    return null;
  }
}

/**
 * Starts the novel over: moves `.nexus/` and the translations folder into `.kit-backups/<date>/` and recreates a
 * fresh `.nexus/` that keeps the novel settings (`project.json`) and the style guide, copied from the old ones.
 * Nothing is ever deleted; chapters are never touched. A failure halfway is reported with what was
 * already moved and where, and nothing is rolled back or recreated.
 */
export async function resetProject(
  novelDir: string,
  options: ResetOptions = {},
): Promise<ResetResult> {
  const move = options.rename ?? rename;
  const previous = await readPreviousConfig(novelDir);
  const outputDir = options.outputDir ?? previous?.translation?.outputDir ?? 'TRANSLATED_ES';
  // same rules as the project config: a plain folder name, never a path
  const output = TranslationConfig.shape.outputDir.parse(outputDir);
  const previousStyle = await readFile(stylePath(novelDir), 'utf8').catch((error: unknown) => {
    if (isNotFound(error)) return null;
    throw error;
  });
  const names = [NEXUS_DIR, output];
  const present: string[] = [];
  for (const name of names) if (await exists(join(novelDir, name))) present.push(name);

  const backupDir = await createBackupDir(novelDir, backupStamp(options.now ?? new Date()));
  const moved: string[] = [];
  for (const name of present) {
    try {
      await move(join(novelDir, name), join(backupDir, name));
      moved.push(name);
    } catch (error) {
      const done = moved.length > 0 ? moved.join(', ') : 'nada';
      throw new Error(
        `No se pudo mover "${name}" al respaldo (${(error as Error).message}). ` +
          `Ya movido a ${backupDir}: ${done}. No se borró nada; revisá esas carpetas antes de reintentar.`,
        { cause: error },
      );
    }
  }
  if (previous) await writeProjectConfig(novelDir, previous);
  if (previousStyle !== null) await writeStyleGuide(novelDir, previousStyle);
  await initProject(novelDir);
  return { backupDir, moved, settings: previous ? 'kept' : 'defaults' };
}
