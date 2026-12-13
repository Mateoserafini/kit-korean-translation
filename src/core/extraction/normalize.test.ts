import { describe, expect, it } from 'vitest';
import { editDistance, similarity } from './distance';
import { normalizeHangul, normalizeLatin, PARTICLES } from './normalize';

describe('PARTICLES', () => {
  it('contains the spec list', () => {
    for (const p of [
      '가',
      '이',
      '은',
      '는',
      '을',
      '를',
      '의',
      '에',
      '에게',
      '께',
      '와',
      '과',
      '도',
      '만',
      '님',
      '에서',
      '한테',
      '로',
      '으로',
      '랑',
      '이랑',
      '께서',
      '부터',
      '까지',
      '처럼',
      '보다',
    ]) {
      expect(PARTICLES).toContain(p);
    }
  });
});

describe('normalizeHangul', () => {
  it.each([
    '시로네가',
    '시로네는',
    '시로네의',
    '시로네를',
    '시로네에게',
    '시로네께서',
    '시로네에서',
    '시로네처럼',
    '시로네님',
  ])('%s -> 시로네', (s) => expect(normalizeHangul(s)).toBe('시로네'));
  it('trims and removes spaces and punctuation', () => {
    expect(normalizeHangul('  시로네 는. ')).toBe('시로네');
    expect(normalizeHangul('"시로네"')).toBe('시로네');
  });
  it('picks the longest particle (에게 over 에, 으로 over 로)', () => {
    expect(normalizeHangul('마법사에게')).toBe('마법사');
    expect(normalizeHangul('마법사으로')).toBe('마법사');
  });
  it('strips only one particle', () => {
    expect(normalizeHangul('시로네에게는')).toBe('시로네에게');
  });
  it('keeps names that do not end in a particle', () => {
    expect(normalizeHangul('에이미')).toBe('에이미');
    expect(normalizeHangul('시로네')).toBe('시로네');
  });
  it('never leaves fewer than 2 syllables', () => {
    expect(normalizeHangul('이리')).toBe('이리');
    expect(normalizeHangul('아이')).toBe('아이');
    expect(normalizeHangul('리안')).toBe('리안');
    expect(normalizeHangul('하이')).toBe('하이');
  });
  it('can skip particle stripping', () => {
    expect(normalizeHangul('시로네는', { stripParticle: false })).toBe('시로네는');
  });
});

describe('normalizeLatin', () => {
  it('lowercases and strips accents, punctuation and spaces', () => {
    expect(normalizeLatin('  Shi-Róne! ')).toBe('shirone');
    expect(normalizeLatin('Barrera Absoluta')).toBe('barreraabsoluta');
  });
});

describe('distance', () => {
  it('computes Levenshtein on syllables', () => {
    expect(editDistance('시로네', '시로네')).toBe(0);
    expect(editDistance('시로네', '시루네')).toBe(1);
    expect(editDistance('', '리안')).toBe(2);
  });
  it('computes similarity', () => {
    expect(similarity('', '')).toBe(1);
    expect(similarity('abcd', 'abcx')).toBeCloseTo(0.75);
    expect(similarity('ab', 'cd')).toBe(0);
  });
});
