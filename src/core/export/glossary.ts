import { nameForBatch } from '../names';
import type { BatchSnapshot, EntityRegistry, EntityType, TranslationType } from '../schemas';

export type ExportScope =
  { kind: 'batch'; batchId: number } | { kind: 'untilChapter'; chapter: number };

export interface GlossaryEntry {
  type: EntityType;
  hangul: string;
  hangulVariants: string[];
  nameEs: string;
  fullNameEs?: string;
  translationType?: TranslationType;
  role: string;
  description: string;
  firstSeenChapter: number;
}

export interface Glossary {
  scope: ExportScope;
  /** Batch whose names and snapshots were used; undefined when no batch applies. */
  batchId?: number;
  /** Last chapter covered by the glossary. */
  toChapter: number;
  /** Summary of the scope batch (only for batch scope). */
  summary?: string;
  entries: GlossaryEntry[];
  warnings: string[];
}

export const TYPE_ORDER: readonly EntityType[] = ['character', 'skill', 'place', 'term'];

/**
 * Glossary as of a scope, with no spoilers: only entities first seen up to the scope end, names resolved
 * for the scope batch, and role/description from that batch or the latest earlier snapshot that has the entity.
 * For `untilChapter` the batch is the one containing the chapter, else the last batch starting before it.
 */
export function buildGlossary(
  registry: EntityRegistry,
  batches: BatchSnapshot[],
  scope: ExportScope,
): Glossary {
  const sorted = [...batches].sort((a, b) => a.batchId - b.batchId);
  let scopeBatch: BatchSnapshot | undefined;
  let toChapter: number;
  if (scope.kind === 'batch') {
    scopeBatch = sorted.find((b) => b.batchId === scope.batchId);
    if (!scopeBatch) throw new Error(`Unknown batch: ${scope.batchId}`);
    toChapter = scopeBatch.toChapter;
  } else {
    toChapter = scope.chapter;
    scopeBatch =
      sorted.find((b) => b.fromChapter <= scope.chapter && scope.chapter <= b.toChapter) ??
      [...sorted].reverse().find((b) => b.fromChapter <= scope.chapter);
  }

  const visible = scopeBatch ? sorted.filter((b) => b.batchId <= scopeBatch.batchId) : [];
  const known = new Set(registry.entities.map((e) => e.id));
  const warnings: string[] = [];
  for (const b of visible) {
    for (const entry of b.entries) {
      if (!known.has(entry.entityId)) {
        warnings.push(
          `Lote ${b.batchId}: la entidad "${entry.entityId}" no existe en el registro.`,
        );
      }
    }
  }

  const entries = registry.entities
    .filter((e) => e.firstSeenChapter <= toChapter)
    .map((e): GlossaryEntry => {
      const snap = [...visible]
        .reverse()
        .map((b) => b.entries.find((x) => x.entityId === e.id))
        .find((x) => x !== undefined);
      return {
        type: e.type,
        hangul: e.hangul,
        hangulVariants: e.hangulVariants,
        nameEs: scopeBatch ? nameForBatch(e, scopeBatch.batchId) : e.nameEs,
        ...(e.fullNameEs !== undefined && { fullNameEs: e.fullNameEs }),
        ...(e.translationType !== undefined && { translationType: e.translationType }),
        role: snap?.role ?? '',
        description: snap?.description ?? '',
        firstSeenChapter: e.firstSeenChapter,
      };
    })
    .sort(
      (a, b) =>
        TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
        a.firstSeenChapter - b.firstSeenChapter ||
        a.nameEs.localeCompare(b.nameEs, 'es'),
    );

  return {
    scope,
    ...(scopeBatch && { batchId: scopeBatch.batchId }),
    toChapter,
    ...(scope.kind === 'batch' && scopeBatch && { summary: scopeBatch.summary }),
    entries,
    warnings,
  };
}
