import type { Entity } from './schemas';

/** Spanish name of an entity as of a batch: latest override with fromBatch <= batchId, else the base name. */
export function nameForBatch(
  entity: Pick<Entity, 'nameEs' | 'nameOverrides'>,
  batchId: number,
): string {
  let best: { fromBatch: number; nameEs: string } | undefined;
  for (const o of entity.nameOverrides) {
    if (o.fromBatch <= batchId && (!best || o.fromBatch > best.fromBatch)) best = o;
  }
  return best ? best.nameEs : entity.nameEs;
}
