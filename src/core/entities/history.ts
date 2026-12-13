import type { BatchSnapshot } from '../schemas';

export interface EntityHistoryEntry {
  batchId: number;
  fromChapter: number;
  toChapter: number;
  /** Status of the batch snapshot (open or closed). */
  status: BatchSnapshot['status'];
  role: string;
  description: string;
  state: string;
  /** True when the entity debuted in this batch. */
  isNew: boolean;
}

/** Per-batch view of an entity, ascending by batchId. Batches without the entity are skipped. */
export function entityHistory(entityId: string, batches: BatchSnapshot[]): EntityHistoryEntry[] {
  return [...batches]
    .sort((a, b) => a.batchId - b.batchId)
    .flatMap((b) => {
      const entry = b.entries.find((e) => e.entityId === entityId);
      if (!entry) return [];
      return [
        {
          batchId: b.batchId,
          fromChapter: b.fromChapter,
          toChapter: b.toChapter,
          status: b.status,
          role: entry.role,
          description: entry.description,
          state: entry.state,
          isNew: b.newEntityIds.includes(entityId),
        },
      ];
    });
}
