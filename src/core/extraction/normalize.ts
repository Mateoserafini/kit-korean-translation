/**
 * Korean particles stripped from the end of a name (D12: the list is built by the agent and pinned in tests).
 * Longest match wins, so 에게 is tried before 에 and 으로 before 로.
 */
export const PARTICLES: readonly string[] = [
  '께서',
  '에게',
  '에서',
  '한테',
  '부터',
  '까지',
  '처럼',
  '보다',
  '이랑',
  '으로',
  '가',
  '이',
  '은',
  '는',
  '을',
  '를',
  '의',
  '에',
  '께',
  '와',
  '과',
  '도',
  '만',
  '님',
  '로',
  '랑',
];

const PARTICLES_LONGEST_FIRST = [...PARTICLES].sort((a, b) => b.length - a.length);

/** A particle is only stripped when at least this many syllables remain (이리, 시로네 stay intact). */
export const MIN_STEM_SYLLABLES = 2;

/** Removes whitespace, punctuation and symbols. */
function stripNoise(s: string): string {
  return s.normalize('NFC').replace(/[\p{White_Space}\p{P}\p{S}]/gu, '');
}

/**
 * Normalizes hangul: trims, removes spaces and punctuation and strips ONE trailing particle,
 * never leaving fewer than {@link MIN_STEM_SYLLABLES} syllables.
 * A name that really ends in a particle syllable (e.g. a 3-syllable name ending in 이) is ambiguous here;
 * callers that compare against known names also compare with `stripParticle: false`.
 */
export function normalizeHangul(s: string, opts: { stripParticle?: boolean } = {}): string {
  const clean = stripNoise(s);
  if (opts.stripParticle === false) return clean;
  const length = Array.from(clean).length;
  for (const p of PARTICLES_LONGEST_FIRST) {
    if (clean.endsWith(p) && length - Array.from(p).length >= MIN_STEM_SYLLABLES) {
      return clean.slice(0, clean.length - p.length);
    }
  }
  return clean;
}

/** Normalizes a Spanish/Latin name: lowercase, no accents, punctuation or spaces. */
export function normalizeLatin(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}
