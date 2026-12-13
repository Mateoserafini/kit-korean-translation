import { editDistance, similarity, toJamo } from './distance';
import { normalizeHangul, normalizeLatin } from './normalize';
import type { Candidate, Entity, EntityRegistry, ExtractionResult, Quote } from '../schemas';

export const MIN_NAME_SIMILARITY = 0.75;
/** Jamo-level similarity that catches 리안 / 라이안 (2 jamo edits out of 7). */
export const MIN_JAMO_SIMILARITY = 0.7;

function hangulForms(e: Entity): string[] {
  return [e.hangul, ...e.hangulVariants];
}

/** Exact match on hangul + variants, with and without particle stripping (names that end in a particle syllable). */
function matchesExactly(hangul: string, e: Entity): boolean {
  const raw = normalizeHangul(hangul, { stripParticle: false });
  const stem = normalizeHangul(hangul);
  return hangulForms(e).some((f) => {
    const fr = normalizeHangul(f, { stripParticle: false });
    return fr === raw || fr === stem || normalizeHangul(f) === stem;
  });
}

function hangulScore(a: string, b: string): number {
  const limit = Math.max(Array.from(a).length, Array.from(b).length) <= 3 ? 1 : 2;
  const syl = similarity(a, b);
  if (editDistance(a, b) <= limit || syl >= MIN_NAME_SIMILARITY) return Math.max(syl, 0.75);
  const ja = toJamo(a);
  const jb = toJamo(b);
  const jamoSim = similarity(ja, jb);
  if (editDistance(ja, jb) <= 2 && jamoSim >= MIN_JAMO_SIMILARITY) return jamoSim;
  return 0;
}

function bestSimilar(hangul: string, nameEs: string, registry: EntityRegistry): string | undefined {
  const h = normalizeHangul(hangul);
  const n = normalizeLatin(nameEs);
  let best: { id: string; score: number } | undefined;
  for (const e of registry.entities) {
    let score = 0;
    for (const f of hangulForms(e)) score = Math.max(score, hangulScore(h, normalizeHangul(f)));
    if (n.length > 0) {
      const ns = similarity(n, normalizeLatin(e.nameEs));
      if (ns >= MIN_NAME_SIMILARITY) score = Math.max(score, ns);
    }
    if (score > 0 && (!best || score > best.score)) best = { id: e.id, score };
  }
  return best?.id;
}

/** Trimmed, non-empty, deduped variants that differ from the entity's own hangul. */
function cleanVariants(hangul: string, variants: readonly string[] | undefined): string[] {
  const own = hangul.trim();
  const out: string[] = [];
  for (const v of variants ?? []) {
    const t = v.trim();
    if (t !== '' && t !== own && !out.includes(t)) out.push(t);
  }
  return out;
}

function mergeQuotes(a: readonly Quote[], b: readonly Quote[]): Quote[] {
  const seen = new Set<string>();
  const out: Quote[] = [];
  for (const q of [...a, ...b]) {
    const k = `${q.chapter}|${q.text}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(q);
    }
  }
  return out;
}

/**
 * Classifies the extraction into review candidates (spec §3.5).
 * - exact hangul/variant match -> `match`; similar hangul or nameEs -> `possible-duplicate`; else `new`.
 * - candidates with the same normalized hangul inside one extraction are merged (quotes unioned).
 * - newVariants/updatedRoles become `match` candidates of their entity; one whose base hangul is neither
 *   in the registry nor a new entity of this extraction is skipped (nothing to attach it to).
 * - ids are `cand-<first chunk chapter>-<normalized hangul>`: stable for the same input.
 */
export function classifyCandidates(
  extraction: ExtractionResult,
  registry: EntityRegistry,
  opts: { chunkChapters: readonly number[] },
): Candidate[] {
  const first = opts.chunkChapters.length > 0 ? Math.min(...opts.chunkChapters) : 0;
  const byKey = new Map<string, Candidate>();
  const idFor = (hangul: string) => `cand-${first}-${normalizeHangul(hangul)}`;
  const entityFor = (hangul: string) => registry.entities.find((e) => matchesExactly(hangul, e));

  const classify = (
    hangul: string,
    variants: readonly string[],
    nameEs: string,
  ): Pick<Candidate, 'classification' | 'matchedEntityId'> => {
    const exact = entityFor(hangul) ?? variants.map(entityFor).find((e) => e !== undefined);
    if (exact) return { classification: 'match', matchedEntityId: exact.id };
    const similar = bestSimilar(hangul, nameEs, registry);
    if (similar) return { classification: 'possible-duplicate', matchedEntityId: similar };
    return { classification: 'new' };
  };

  const add = (c: Omit<Candidate, 'id'>) => {
    const id = idFor(c.hangul);
    const prev = byKey.get(id);
    if (!prev) {
      byKey.set(id, { ...c, id });
      return;
    }
    const variants = cleanVariants(prev.hangul, [
      ...(prev.hangulVariants ?? []),
      ...(c.hangulVariants ?? []),
    ]);
    byKey.set(id, {
      ...prev,
      ...(variants.length > 0 && { hangulVariants: variants }),
      role: prev.role || c.role,
      description: prev.description || c.description,
      quotes: mergeQuotes(prev.quotes, c.quotes),
    });
  };

  for (const n of extraction.newEntities) {
    const { hangulVariants: _raw, ...rest } = n;
    void _raw;
    const variants = cleanVariants(n.hangul, n.hangulVariants);
    add({
      ...rest,
      ...(variants.length > 0 && { hangulVariants: variants }),
      ...classify(n.hangul, variants, n.nameEs),
    });
  }
  for (const v of extraction.newVariants) {
    const base = entityFor(v.hangul);
    if (!base) continue;
    add({
      hangul: v.variant,
      nameEs: base.nameEs,
      type: base.type,
      role: '',
      description: '',
      quotes: [v.quote],
      classification: 'match',
      matchedEntityId: base.id,
    });
  }
  for (const r of extraction.updatedRoles) {
    const base = entityFor(r.hangul);
    if (base) {
      add({
        hangul: r.hangul,
        nameEs: base.nameEs,
        type: base.type,
        role: r.role,
        description: r.description,
        quotes: r.quotes,
        classification: 'match',
        matchedEntityId: base.id,
      });
      continue;
    }
    const inExtraction = byKey.get(idFor(r.hangul));
    if (inExtraction)
      add({ ...inExtraction, role: r.role, description: r.description, quotes: r.quotes });
  }
  return [...byKey.values()];
}
