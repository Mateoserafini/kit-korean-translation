import type { BatchCloseInput, BatchSnapshot } from '@core/index';

export interface RoleDraft {
  entityId: string;
  role: string;
  description: string;
}

/** Editable copy of the roles of a batch, in snapshot order. */
export function draftRoles(snapshot: BatchSnapshot): RoleDraft[] {
  return snapshot.entries.map((e) => ({
    entityId: e.entityId,
    role: e.role,
    description: e.description,
  }));
}

export function updateRole(
  drafts: readonly RoleDraft[],
  entityId: string,
  change: Partial<Pick<RoleDraft, 'role' | 'description'>>,
): RoleDraft[] {
  return drafts.map((d) => (d.entityId === entityId ? { ...d, ...change } : d));
}

/** Payload of `review.closeBatch`; the summary is trimmed and must not be empty. */
export function toCloseInput(summary: string, roles: readonly RoleDraft[]): BatchCloseInput {
  return { summary: summary.trim(), roles: roles.map((r) => ({ ...r })) };
}

export const canConfirmClose = (summary: string): boolean => summary.trim() !== '';
