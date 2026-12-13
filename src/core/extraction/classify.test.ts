import { describe, expect, it } from 'vitest';
import { classifyCandidates } from './classify';
import { registry } from './fixtures';
import type { ExtractionResult } from '../schemas';

const q = (chapter: number, text: string) => ({ chapter, text });
const base = { type: 'character' as const, role: 'r', description: 'd' };
const ex = (p: Partial<ExtractionResult>): ExtractionResult => ({
  newEntities: [],
  newVariants: [],
  updatedRoles: [],
  ...p,
});
const opts = { chunkChapters: [3, 4, 5] };

describe('classifyCandidates', () => {
  it('exact match on hangul, ignoring particles', () => {
    const [c] = classifyCandidates(
      ex({
        newEntities: [
          { ...base, hangul: '시로네가', nameEs: 'Shirone', quotes: [q(3, '시로네가')] },
        ],
      }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'match', matchedEntityId: 'ent-1' });
  });
  it('exact match on a known variant', () => {
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '시론', nameEs: 'Siron', quotes: [q(3, '시론')] }] }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'match', matchedEntityId: 'ent-1' });
  });
  it('가-ending names still match exactly (unstripped comparison)', () => {
    const reg = {
      version: 1 as const,
      entities: [{ ...registry.entities[0]!, id: 'ent-7', hangul: '아델리이', hangulVariants: [] }],
    };
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '아델리이', nameEs: 'Adelii', quotes: [q(3, 'x')] }] }),
      reg,
      opts,
    );
    expect(c).toMatchObject({ classification: 'match', matchedEntityId: 'ent-7' });
  });
  it('리안 vs 라이안 is a possible-duplicate', () => {
    const [c] = classifyCandidates(
      ex({
        newEntities: [{ ...base, hangul: '라이안', nameEs: 'Laian', quotes: [q(3, '라이안')] }],
      }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'possible-duplicate', matchedEntityId: 'ent-2' });
  });
  it('possible-duplicate by nameEs similarity (Shirone vs Shiron)', () => {
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '전혀다름', nameEs: 'Shiron', quotes: [q(3, 'x')] }] }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'possible-duplicate', matchedEntityId: 'ent-1' });
  });
  it('unrelated is new, with no matchedEntityId', () => {
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '카이저', nameEs: 'Kaiser', quotes: [q(3, 'x')] }] }),
      registry,
      opts,
    );
    expect(c!.classification).toBe('new');
    expect(c!.matchedEntityId).toBeUndefined();
  });
  it('does not flag 에이미 as a duplicate of 에이', () => {
    const reg = { version: 1 as const, entities: [{ ...registry.entities[0]!, hangul: '에이미' }] };
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '에이미', nameEs: 'Amy', quotes: [q(3, 'x')] }] }),
      reg,
      opts,
    );
    expect(c).toMatchObject({ classification: 'match' });
  });
  it('merges duplicates inside one extraction and unions quotes', () => {
    const out = classifyCandidates(
      ex({
        newEntities: [
          { ...base, hangul: '카이저', nameEs: 'Kaiser', quotes: [q(3, 'a')] },
          { ...base, hangul: '카이저는', nameEs: 'Kaiser', quotes: [q(3, 'a'), q(4, 'b')] },
        ],
      }),
      registry,
      opts,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.quotes).toEqual([q(3, 'a'), q(4, 'b')]);
  });
  it('maps newVariants and updatedRoles to match candidates', () => {
    const out = classifyCandidates(
      ex({
        newVariants: [{ hangul: '시로네', variant: '시로', quote: q(4, '시로야') }],
        updatedRoles: [
          { hangul: '리안', role: 'rival', description: 'dd', quotes: [q(5, '리안')] },
        ],
      }),
      registry,
      opts,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      hangul: '시로',
      classification: 'match',
      matchedEntityId: 'ent-1',
      nameEs: 'Shirone',
    });
    expect(out[1]).toMatchObject({ hangul: '리안', role: 'rival', matchedEntityId: 'ent-2' });
  });
  it('skips variants of unknown entities', () => {
    expect(
      classifyCandidates(
        ex({ newVariants: [{ hangul: '없음이', variant: '없', quote: q(3, 'x') }] }),
        registry,
        opts,
      ),
    ).toEqual([]);
  });
  it('carries trimmed, deduped variants (without its own hangul) into the candidate', () => {
    const [c] = classifyCandidates(
      ex({
        newEntities: [
          {
            ...base,
            hangul: '카이저',
            nameEs: 'Kaiser',
            hangulVariants: [' 아르 카이저 ', '아르 카이저', '카이저', ''],
            quotes: [q(3, 'x')],
          },
        ],
      }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'new', hangulVariants: ['아르 카이저'] });
  });
  it('omits hangulVariants when there are none', () => {
    const [c] = classifyCandidates(
      ex({ newEntities: [{ ...base, hangul: '카이저', nameEs: 'Kaiser', quotes: [q(3, 'x')] }] }),
      registry,
      opts,
    );
    expect(c).not.toHaveProperty('hangulVariants');
  });
  it('matches the registry entity when only a variant matches', () => {
    const [c] = classifyCandidates(
      ex({
        newEntities: [
          {
            ...base,
            hangul: '오젠트',
            nameEs: 'Ogent',
            hangulVariants: ['시론'],
            quotes: [q(3, 'x')],
          },
        ],
      }),
      registry,
      opts,
    );
    expect(c).toMatchObject({ classification: 'match', matchedEntityId: 'ent-1' });
  });
  it('unions variants of duplicates inside one extraction', () => {
    const out = classifyCandidates(
      ex({
        newEntities: [
          { ...base, hangul: '카이저', nameEs: 'K', hangulVariants: ['a b'], quotes: [q(3, 'a')] },
          {
            ...base,
            hangul: '카이저는',
            nameEs: 'K',
            hangulVariants: ['a b', 'c d'],
            quotes: [q(3, 'a')],
          },
        ],
      }),
      registry,
      opts,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.hangulVariants).toEqual(['a b', 'c d']);
  });
  it('has stable ids and does not mutate inputs', () => {
    const e = ex({
      newEntities: [{ ...base, hangul: '카이저', nameEs: 'Kaiser', quotes: [q(3, 'x')] }],
    });
    const before = JSON.stringify([e, registry]);
    const a = classifyCandidates(e, registry, opts);
    expect(a[0]!.id).toBe('cand-3-카이저');
    expect(classifyCandidates(e, registry, opts)).toEqual(a);
    expect(JSON.stringify([e, registry])).toBe(before);
  });
});
