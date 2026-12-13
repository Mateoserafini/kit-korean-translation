/** Levenshtein edit distance over code points (so it works on Hangul syllables). */
export function editDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (x.length === 0) return y.length;
  if (y.length === 0) return x.length;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[y.length]!;
}

/** 1 - distance / longest length; 1 means identical, 0 nothing in common. Two empty strings are identical. */
export function similarity(a: string, b: string): number {
  const max = Math.max(Array.from(a).length, Array.from(b).length);
  return max === 0 ? 1 : 1 - editDistance(a, b) / max;
}

/** Splits syllables into jamo (NFD) so 리안 and 라이안 are 2 edits apart instead of 2 of 3 syllables. */
export function toJamo(s: string): string {
  return s.normalize('NFD');
}
