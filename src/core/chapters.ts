const CHAPTER_PATTERN = /^Chapter - (\d+) - /;

/** Chapter number from a `Chapter - N - ...` file name, or null if it does not match. */
export function parseChapterNumber(filename: string): number | null {
  const match = CHAPTER_PATTERN.exec(filename);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) ? n : null;
}

export interface PlannedChapter {
  number: number;
  filename: string;
}

export interface PlannedChunk {
  /** 1-based position inside the batch. */
  id: number;
  fromChapter: number;
  toChapter: number;
  chapters: PlannedChapter[];
}

export interface PlannedBatch {
  /** 1-based. */
  id: number;
  fromChapter: number;
  toChapter: number;
  chunks: PlannedChunk[];
}

export interface ChapterPlan {
  chapters: PlannedChapter[];
  batches: PlannedBatch[];
}

function chunked<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Sorts chapters numerically and groups them into batches of consecutive chapters, each split into chunks. */
export function planChapters(
  filenames: string[],
  sizes: { chunkSize: number; batchSize: number },
): ChapterPlan {
  const { chunkSize, batchSize } = sizes;
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new Error(`Invalid chunkSize: ${chunkSize}`);
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error(`Invalid batchSize: ${batchSize}`);
  }

  const chapters: PlannedChapter[] = [];
  const seen = new Map<number, string>();
  for (const filename of filenames) {
    const number = parseChapterNumber(filename);
    if (number === null) continue;
    const previous = seen.get(number);
    if (previous !== undefined) {
      throw new Error(`Duplicate chapter number ${number}: "${previous}" and "${filename}"`);
    }
    seen.set(number, filename);
    chapters.push({ number, filename });
  }
  chapters.sort((a, b) => a.number - b.number);

  const batches = chunked(chapters, batchSize).map((batchChapters, bi): PlannedBatch => {
    const chunks = chunked(batchChapters, chunkSize).map((c, ci): PlannedChunk => ({
      id: ci + 1,
      fromChapter: c[0]!.number,
      toChapter: c[c.length - 1]!.number,
      chapters: c,
    }));
    return {
      id: bi + 1,
      fromChapter: batchChapters[0]!.number,
      toChapter: batchChapters[batchChapters.length - 1]!.number,
      chunks,
    };
  });
  return { chapters, batches };
}

/** `batch_01.json` (two digits, more when above 99). */
export function batchFileName(batchId: number): string {
  return `batch_${String(batchId).padStart(2, '0')}.json`;
}

/** `0001.json`. */
export function runFileName(runId: number): string {
  return `${String(runId).padStart(4, '0')}.json`;
}
