import type { EntityRegistry } from '../schemas';

export interface ChunkChapter {
  number: number;
  text: string;
}

export interface ScanHit {
  entityId: string;
  chapters: number[];
}

/**
 * Local scan (no AI): which known entities (hangul + hangulVariants) appear in which chapters.
 * A plain substring search also finds particle-suffixed forms (시로네가, 시로네는, 시로네의...).
 * Entities that appear nowhere are omitted; hits follow registry order, chapters are sorted and unique.
 */
export function scanChunk(chapters: readonly ChunkChapter[], registry: EntityRegistry): ScanHit[] {
  const hits: ScanHit[] = [];
  for (const entity of registry.entities) {
    const forms = [entity.hangul, ...entity.hangulVariants].filter((f) => f.length > 0);
    const found = new Set<number>();
    for (const ch of chapters) {
      if (forms.some((f) => ch.text.includes(f))) found.add(ch.number);
    }
    if (found.size > 0) {
      hits.push({ entityId: entity.id, chapters: [...found].sort((a, b) => a - b) });
    }
  }
  return hits;
}

/**
 * Returns a new registry with `chaptersSeen` merged (sorted, unique). Never mutates.
 * Locked entities ALSO get chaptersSeen: "locked" protects names, type and variants from the AI,
 * and the local scan is not an AI modification (spec §2.1, §3.2).
 */
export function applySeen(registry: EntityRegistry, scan: readonly ScanHit[]): EntityRegistry {
  const byId = new Map(scan.map((h) => [h.entityId, h.chapters]));
  return {
    ...registry,
    entities: registry.entities.map((e) => {
      const add = byId.get(e.id);
      if (!add) return e;
      return { ...e, chaptersSeen: mergeChapters(e.chaptersSeen, add) };
    }),
  };
}

export function mergeChapters(a: readonly number[], b: readonly number[]): number[] {
  return [...new Set([...a, ...b])].sort((x, y) => x - y);
}
