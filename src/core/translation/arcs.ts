import { z } from 'zod';
import { parseChapterNumber } from '../chapters';
import { parseKoreanArc, parseSpanishFileName } from './filenames';

/** `.nexus/arcs.json`: Spanish arc title of each Korean arc, reused for every part of the arc. */
export const ArcTitles = z.object({
  version: z.literal(1),
  arcs: z.record(z.string(), z.string()),
});
export type ArcTitles = z.infer<typeof ArcTitles>;

export interface ArcConflict {
  arcKo: string;
  kept: string;
  other: string;
  chapter: number;
}

/** Maps arcKo -> arcEs through the chapter number of existing translations. First seen wins; conflicts are reported. */
export function seedArcTitles(
  koreanFiles: readonly string[],
  spanishFiles: readonly string[],
): { arcs: Record<string, string>; conflicts: ArcConflict[] } {
  const spanish = new Map<number, string>();
  for (const name of spanishFiles) {
    const parsed = parseSpanishFileName(name);
    if (parsed && !spanish.has(parsed.chapter)) spanish.set(parsed.chapter, parsed.arcEs);
  }
  const korean = koreanFiles
    .map((name) => ({ chapter: parseChapterNumber(name), arc: parseKoreanArc(name) }))
    .filter(
      (k): k is { chapter: number; arc: NonNullable<typeof k.arc> } =>
        k.chapter !== null && k.arc !== null,
    )
    .sort((a, b) => a.chapter - b.chapter);

  const arcs: Record<string, string> = {};
  const conflicts: ArcConflict[] = [];
  for (const { chapter, arc } of korean) {
    const arcEs = spanish.get(chapter);
    if (arcEs === undefined) continue;
    const kept = arcs[arc.arcKo];
    if (kept === undefined) arcs[arc.arcKo] = arcEs;
    else if (kept !== arcEs) conflicts.push({ arcKo: arc.arcKo, kept, other: arcEs, chapter });
  }
  return { arcs, conflicts };
}

/** Most common title among the Spanish file names (ties: first seen), or null when none matches. */
export function inferSpanishTitle(spanishFiles: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const name of spanishFiles) {
    const parsed = parseSpanishFileName(name);
    if (parsed) counts.set(parsed.title, (counts.get(parsed.title) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [title, count] of counts) {
    if (count > bestCount) {
      best = title;
      bestCount = count;
    }
  }
  return best;
}
