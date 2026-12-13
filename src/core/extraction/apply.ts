import { mergeChapters } from './scan';
import { normalizeHangul } from './normalize';
import type { BatchEntry, Candidate, Entity, EntityRegistry } from '../schemas';

/** Next free id: `ent-<n>` with n = highest existing number + 1. */
export function nextEntityId(registry: EntityRegistry): string {
  let max = 0;
  for (const e of registry.entities) {
    const m = /^ent-(\d+)$/.exec(e.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `ent-${max + 1}`;
}

function quoteChapters(c: Candidate): number[] {
  return mergeChapters(
    [],
    c.quotes.map((q) => q.chapter),
  );
}

function knownTo(forms: readonly string[], hangul: string): boolean {
  const raw = normalizeHangul(hangul, { stripParticle: false });
  return forms.some((f) => normalizeHangul(f, { stripParticle: false }) === raw);
}

/** Forms (in order, deduped) that the entity does not know yet. */
function unknownForms(known: readonly string[], forms: readonly string[]): string[] {
  const out: string[] = [];
  for (const f of forms) {
    const t = f.trim();
    if (t !== '' && !knownTo(known, t) && !knownTo(out, t)) out.push(t);
  }
  return out;
}

function update(registry: EntityRegistry, id: string, fn: (e: Entity) => Entity): EntityRegistry {
  if (!registry.entities.some((e) => e.id === id)) throw new Error(`Unknown entity: ${id}`);
  return { ...registry, entities: registry.entities.map((e) => (e.id === id ? fn(e) : e)) };
}

/**
 * Approves a candidate. Returns the new registry and the entity it ended up in.
 * - `new` (and `possible-duplicate`: the human decided it is distinct) creates an approved entity,
 *   firstSeenChapter = lowest quote chapter.
 * - `match` adds the hangul as variant if unknown and merges chapters. A `locked` entity only gets
 *   chaptersSeen: its names, type and variants are never touched by an AI-proposed candidate.
 */
export function approveCandidate(
  registry: EntityRegistry,
  candidate: Candidate,
): { registry: EntityRegistry; entityId: string } {
  const chapters = quoteChapters(candidate);
  if (candidate.classification === 'match') {
    const id = candidate.matchedEntityId;
    if (!id) throw new Error('A match candidate needs matchedEntityId');
    return {
      entityId: id,
      registry: update(registry, id, (e) => ({
        ...e,
        hangulVariants:
          e.status !== 'locked'
            ? [
                ...e.hangulVariants,
                ...unknownForms(
                  [e.hangul, ...e.hangulVariants],
                  [candidate.hangul, ...(candidate.hangulVariants ?? [])],
                ),
              ]
            : e.hangulVariants,
        chaptersSeen: mergeChapters(e.chaptersSeen, chapters),
      })),
    };
  }
  const entityId = nextEntityId(registry);
  const entity: Entity = {
    id: entityId,
    type: candidate.type,
    hangul: candidate.hangul.trim(),
    hangulVariants: unknownForms([candidate.hangul], candidate.hangulVariants ?? []),
    nameEs: candidate.nameEs,
    nameOverrides: [],
    ...(candidate.fullNameEs !== undefined && { fullNameEs: candidate.fullNameEs }),
    ...(candidate.translationType !== undefined && { translationType: candidate.translationType }),
    firstSeenChapter: chapters[0] ?? 0,
    chaptersSeen: chapters,
    status: 'approved',
  };
  return { entityId, registry: { ...registry, entities: [...registry.entities, entity] } };
}

/**
 * Human merge of a candidate into an existing entity: adds its hangul as variant and unions chaptersSeen.
 * Unlike an approved match, a merge is an explicit human choice, so it is allowed on a `locked` entity
 * (the lock stops the AI, not the person); nothing else of the entity changes.
 */
export function mergeCandidate(
  registry: EntityRegistry,
  candidate: Candidate,
  intoEntityId: string,
): EntityRegistry {
  const chapters = quoteChapters(candidate);
  return update(registry, intoEntityId, (e) => ({
    ...e,
    hangulVariants: [
      ...e.hangulVariants,
      ...unknownForms(
        [e.hangul, ...e.hangulVariants],
        [candidate.hangul, ...(candidate.hangulVariants ?? [])],
      ),
    ],
    chaptersSeen: mergeChapters(e.chaptersSeen, chapters),
  }));
}

/** Discarding changes no entity: returns the pending list without the candidate. */
export function discardCandidate(
  candidates: readonly Candidate[],
  candidateId: string,
): Candidate[] {
  return candidates.filter((c) => c.id !== candidateId);
}

/** Open-batch snapshot entry for an approved/merged candidate. Keeps the previous role/state when the candidate brings none. */
export function toBatchEntry(
  candidate: Candidate,
  entityId: string,
  previous?: BatchEntry,
): BatchEntry {
  return {
    entityId,
    role: candidate.role || previous?.role || '',
    description: candidate.description || previous?.description || '',
    state: previous?.state ?? '',
  };
}
