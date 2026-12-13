import type { BatchSnapshot, Entity, EntityRegistry, EntityStatus } from '../schemas';

export interface EntityRemap {
  from: string;
  to: string;
}

function indexOf(registry: EntityRegistry, id: string): number {
  const i = registry.entities.findIndex((e) => e.id === id);
  if (i < 0) throw new Error(`Unknown entity id: ${id}`);
  return i;
}

function update(
  registry: EntityRegistry,
  id: string,
  change: (e: Entity) => Entity,
): EntityRegistry {
  const i = indexOf(registry, id);
  return {
    ...registry,
    entities: registry.entities.map((e, j) => (j === i ? change(e) : e)),
  };
}

/** Lock / unlock / approve. Human action: allowed on any entity. */
export function setEntityStatus(
  registry: EntityRegistry,
  id: string,
  status: EntityStatus,
): EntityRegistry {
  return update(registry, id, (e) => ({ ...e, status }));
}

/** Global rename (D5/D6): the name is read from the registry, so it propagates to closed batches. */
export function renameEntity(registry: EntityRegistry, id: string, nameEs: string): EntityRegistry {
  const name = nameEs.trim();
  if (name === '') throw new Error('nameEs must not be empty');
  return update(registry, id, (e) => ({ ...e, nameEs: name }));
}

/** Sets the name from `fromBatch` onwards; replaces an override with the same fromBatch; keeps them sorted. */
export function setNameOverride(
  registry: EntityRegistry,
  id: string,
  fromBatch: number,
  nameEs: string,
): EntityRegistry {
  const name = nameEs.trim();
  if (name === '') throw new Error('nameEs must not be empty');
  if (!Number.isInteger(fromBatch) || fromBatch < 1) {
    throw new Error(`Invalid fromBatch: ${fromBatch}`);
  }
  return update(registry, id, (e) => ({
    ...e,
    nameOverrides: [
      ...e.nameOverrides.filter((o) => o.fromBatch !== fromBatch),
      { fromBatch, nameEs: name },
    ].sort((a, b) => a.fromBatch - b.fromBatch),
  }));
}

export function removeNameOverride(
  registry: EntityRegistry,
  id: string,
  fromBatch: number,
): EntityRegistry {
  return update(registry, id, (e) => ({
    ...e,
    nameOverrides: e.nameOverrides.filter((o) => o.fromBatch !== fromBatch),
  }));
}

/**
 * Human merge of `dropId` into `keepId`. Keep gets drop's hangul and variants (deduped), the union of
 * chaptersSeen, the smaller firstSeenChapter and the union of nameOverrides (keep wins on equal fromBatch).
 * Works on locked entities: the lock stops the AI, not the user. Drop is removed.
 *
 * Closed batch snapshots are frozen (D6) and keep the old `dropId`; consumers must treat entries
 * with unknown entity ids as stale (export skips them and reports a warning). Open batches can be
 * rewritten with {@link remapBatchEntries}.
 */
export function mergeEntities(
  registry: EntityRegistry,
  keepId: string,
  dropId: string,
): { registry: EntityRegistry; remap: EntityRemap } {
  if (keepId === dropId) throw new Error('Cannot merge an entity into itself');
  const keep = registry.entities[indexOf(registry, keepId)]!;
  const drop = registry.entities[indexOf(registry, dropId)]!;

  const variants = [
    ...new Set([...keep.hangulVariants, drop.hangul, ...drop.hangulVariants]),
  ].filter((v) => v !== keep.hangul);
  const overrides = new Map(drop.nameOverrides.map((o) => [o.fromBatch, o]));
  for (const o of keep.nameOverrides) overrides.set(o.fromBatch, o);

  const merged: Entity = {
    ...keep,
    hangulVariants: variants,
    chaptersSeen: [...new Set([...keep.chaptersSeen, ...drop.chaptersSeen])].sort((a, b) => a - b),
    firstSeenChapter: Math.min(keep.firstSeenChapter, drop.firstSeenChapter),
    nameOverrides: [...overrides.values()].sort((a, b) => a.fromBatch - b.fromBatch),
  };

  return {
    registry: {
      ...registry,
      entities: registry.entities
        .filter((e) => e.id !== dropId)
        .map((e) => (e.id === keepId ? merged : e)),
    },
    remap: { from: dropId, to: keepId },
  };
}

/**
 * Rewrites a batch after a merge. Only OPEN batches change; closed snapshots are returned as-is (D6).
 * If both ids have an entry, the keep entry wins and the drop entry is discarded.
 */
export function remapBatchEntries(batch: BatchSnapshot, remap: EntityRemap): BatchSnapshot {
  if (batch.status === 'closed') return batch;
  const hasKeep = batch.entries.some((e) => e.entityId === remap.to);
  const entries = batch.entries
    .filter((e) => !(hasKeep && e.entityId === remap.from))
    .map((e) => (e.entityId === remap.from ? { ...e, entityId: remap.to } : e));
  const newEntityIds = [
    ...new Set(batch.newEntityIds.map((id) => (id === remap.from ? remap.to : id))),
  ];
  return { ...batch, entries, newEntityIds };
}
