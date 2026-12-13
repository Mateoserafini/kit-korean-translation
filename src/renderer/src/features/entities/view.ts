import { searchEntities } from '@core/index';
import type { Entity, EntityRegistry, EntityStatus, EntityType } from '@core/index';

export const TYPE_LABEL: Record<EntityType, string> = {
  character: 'personaje',
  skill: 'habilidad',
  place: 'lugar',
  term: 'término',
};

export const STATUS_LABEL: Record<EntityStatus, string> = {
  pending: 'pendiente',
  approved: 'aprobada',
  locked: 'bloqueada',
};

/** Status utilities: approved = match, locked = locked, pending = muted. */
export const STATUS_CLASS: Record<EntityStatus, string> = {
  pending: 'text-muted-foreground',
  approved: 'text-status-match',
  locked: 'text-status-locked',
};

export interface EntityFilters {
  query: string;
  type: EntityType | 'all';
  status: EntityStatus | 'all';
}

export const NO_FILTERS: EntityFilters = { query: '', type: 'all', status: 'all' };

/** Search box plus type and status filters, in display order. */
export function filterEntities(registry: EntityRegistry, filters: EntityFilters): Entity[] {
  return searchEntities(registry, filters.query, {
    ...(filters.type !== 'all' && { type: filters.type }),
    ...(filters.status !== 'all' && { status: filters.status }),
  });
}

/** Entities that can receive a merge: everything but the entity being merged away. */
export function mergeTargets(registry: EntityRegistry, dropId: string, query: string): Entity[] {
  return searchEntities(registry, query).filter((e) => e.id !== dropId);
}

export function countPending(registry: EntityRegistry): number {
  return registry.entities.filter((e) => e.status === 'pending').length;
}

/** Row index after a navigation key; stays inside `[0, length)`; -1 when there are no rows. */
export function moveSelection(index: number, key: string, length: number): number {
  if (length === 0) return -1;
  const last = length - 1;
  switch (key) {
    case 'ArrowDown':
      return Math.min(last, index < 0 ? 0 : index + 1);
    case 'ArrowUp':
      return Math.max(0, index < 0 ? 0 : index - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return index;
  }
}

export type OverrideInput =
  { ok: true; fromBatch: number; nameEs: string } | { ok: false; message: string };

/** Validates the "cambiar nombre desde un lote" form: batch number inside the plan and a non-empty name. */
export function parseOverride(batchRaw: string, name: string, batchCount: number): OverrideInput {
  const text = batchRaw.trim();
  if (!/^\d+$/.test(text)) return { ok: false, message: 'El lote debe ser un número entero.' };
  const fromBatch = Number(text);
  if (fromBatch < 1 || fromBatch > batchCount) {
    return { ok: false, message: `El lote debe estar entre 1 y ${batchCount}.` };
  }
  const nameEs = name.trim();
  if (nameEs === '') return { ok: false, message: 'El nombre no puede estar vacío.' };
  return { ok: true, fromBatch, nameEs };
}
