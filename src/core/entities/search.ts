import type { Entity, EntityRegistry, EntityStatus, EntityType } from '../schemas';
import { normalizeHangul, normalizeLatin } from '../extraction/normalize';

export interface SearchFilter {
  type?: EntityType;
  status?: EntityStatus;
}

/** Stable display order: first appearance, then Spanish name. */
export function compareEntities(a: Entity, b: Entity): number {
  return a.firstSeenChapter - b.firstSeenChapter || a.nameEs.localeCompare(b.nameEs, 'es');
}

/**
 * Searches by hangul (main form and variants) and by Spanish name (base, full and overrides).
 * Matching is by substring on normalized text. The query is compared with and without its trailing
 * particle, so `시로네가` finds `시로네`; entity hangul is never particle-stripped.
 * An empty (or all-punctuation) query returns every entity that passes the filters.
 */
export function searchEntities(
  registry: EntityRegistry,
  query: string,
  filter: SearchFilter = {},
): Entity[] {
  const hangulQueries = [
    ...new Set([normalizeHangul(query), normalizeHangul(query, { stripParticle: false })]),
  ].filter((q) => q !== '');
  const latinQuery = normalizeLatin(query);
  const matchAll = latinQuery === '' && hangulQueries.length === 0;

  const matches = (e: Entity): boolean => {
    if (matchAll) return true;
    const hangulForms = [e.hangul, ...e.hangulVariants].map((h) =>
      normalizeHangul(h, { stripParticle: false }),
    );
    if (hangulQueries.some((q) => hangulForms.some((h) => h.includes(q)))) return true;
    const names = [e.nameEs, e.fullNameEs ?? '', ...e.nameOverrides.map((o) => o.nameEs)];
    return latinQuery !== '' && names.some((n) => normalizeLatin(n).includes(latinQuery));
  };

  return registry.entities
    .filter(
      (e) =>
        (!filter.type || e.type === filter.type) && (!filter.status || e.status === filter.status),
    )
    .filter(matches)
    .sort(compareEntities);
}
