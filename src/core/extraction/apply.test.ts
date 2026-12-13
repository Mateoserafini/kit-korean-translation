import { describe, expect, it } from 'vitest';
import {
  approveCandidate,
  discardCandidate,
  mergeCandidate,
  nextEntityId,
  toBatchEntry,
} from './apply';
import { registry } from './fixtures';
import type { Candidate } from '../schemas';

const cand = (p: Partial<Candidate>): Candidate => ({
  id: 'cand-3-x',
  hangul: '카이저',
  nameEs: 'Kaiser',
  type: 'character',
  role: 'rey',
  description: 'd',
  quotes: [
    { chapter: 5, text: 'a' },
    { chapter: 4, text: 'b' },
  ],
  classification: 'new',
  ...p,
});

describe('approveCandidate', () => {
  it('creates an approved entity from a new candidate, firstSeen = min quote chapter', () => {
    const before = JSON.stringify(registry);
    const { registry: r, entityId } = approveCandidate(registry, cand({}));
    expect(entityId).toBe('ent-4');
    expect(r.entities.at(-1)).toMatchObject({
      id: 'ent-4',
      hangul: '카이저',
      nameEs: 'Kaiser',
      status: 'approved',
      firstSeenChapter: 4,
      chaptersSeen: [4, 5],
      hangulVariants: [],
    });
    expect(JSON.stringify(registry)).toBe(before);
  });
  it('treats an approved possible-duplicate as a distinct new entity', () => {
    const { entityId } = approveCandidate(
      registry,
      cand({ classification: 'possible-duplicate', matchedEntityId: 'ent-1' }),
    );
    expect(entityId).toBe('ent-4');
  });
  it('match adds the variant if new and merges chapters', () => {
    const { registry: r, entityId } = approveCandidate(
      registry,
      cand({ hangul: '시로', classification: 'match', matchedEntityId: 'ent-1' }),
    );
    expect(entityId).toBe('ent-1');
    expect(r.entities[0]).toMatchObject({
      hangulVariants: ['시론', '시로'],
      chaptersSeen: [1, 4, 5],
    });
  });
  it('match with a known form adds no variant', () => {
    const { registry: r } = approveCandidate(
      registry,
      cand({ hangul: '시론', classification: 'match', matchedEntityId: 'ent-1' }),
    );
    expect(r.entities[0]!.hangulVariants).toEqual(['시론']);
  });
  it('locked entity keeps names, type and variants; chaptersSeen still merges', () => {
    const { registry: r } = approveCandidate(
      registry,
      cand({ hangul: '윈드', nameEs: 'Other', classification: 'match', matchedEntityId: 'ent-3' }),
    );
    expect(r.entities[2]).toEqual({ ...registry.entities[2]!, chaptersSeen: [4, 5] });
  });
  it('creates the entity with the candidate variants', () => {
    const { registry: r } = approveCandidate(registry, cand({ hangulVariants: ['아르 카이저'] }));
    expect(r.entities.at(-1)!.hangulVariants).toEqual(['아르 카이저']);
  });
  it('match adds the hangul and the unknown variants only', () => {
    const { registry: r } = approveCandidate(
      registry,
      cand({
        hangul: '시로',
        hangulVariants: ['시론', '시로네 아르핀'],
        classification: 'match',
        matchedEntityId: 'ent-1',
      }),
    );
    expect(r.entities[0]!.hangulVariants).toEqual(['시론', '시로', '시로네 아르핀']);
  });
  it('match on a locked entity ignores the variants', () => {
    const { registry: r } = approveCandidate(
      registry,
      cand({
        hangul: '윈드',
        hangulVariants: ['윈드 컷'],
        classification: 'match',
        matchedEntityId: 'ent-3',
      }),
    );
    expect(r.entities[2]).toEqual({ ...registry.entities[2]!, chaptersSeen: [4, 5] });
  });
  it('rejects an unknown or missing match target', () => {
    expect(() => approveCandidate(registry, cand({ classification: 'match' }))).toThrow();
    expect(() =>
      approveCandidate(registry, cand({ classification: 'match', matchedEntityId: 'nope' })),
    ).toThrow('Unknown entity');
  });
});

describe('mergeCandidate', () => {
  it('adds the hangul as variant and unions chapters', () => {
    const r = mergeCandidate(registry, cand({ hangul: '라이안' }), 'ent-2');
    expect(r.entities[1]).toMatchObject({
      hangul: '리안',
      hangulVariants: ['라이안'],
      chaptersSeen: [1, 4, 5],
    });
    expect(registry.entities[1]!.hangulVariants).toEqual([]);
  });
  it('adds the candidate variants too, skipping known ones', () => {
    const r = mergeCandidate(
      registry,
      cand({ hangul: '라이안', hangulVariants: ['오젠트 리안', '리안'] }),
      'ent-2',
    );
    expect(r.entities[1]!.hangulVariants).toEqual(['라이안', '오젠트 리안']);
  });
  it('is allowed into a locked entity (explicit human action) and changes nothing else', () => {
    const r = mergeCandidate(registry, cand({ hangul: '윈드컷터' }), 'ent-3');
    expect(r.entities[2]).toEqual({
      ...registry.entities[2]!,
      hangulVariants: ['윈드컷터'],
      chaptersSeen: [4, 5],
    });
  });
});

describe('discardCandidate / helpers', () => {
  it('removes only that candidate without mutating', () => {
    const list = [cand({ id: 'a' }), cand({ id: 'b' })];
    expect(discardCandidate(list, 'a').map((c) => c.id)).toEqual(['b']);
    expect(list).toHaveLength(2);
  });
  it('nextEntityId skips existing numbers', () => {
    expect(nextEntityId({ version: 1, entities: [] })).toBe('ent-1');
  });
  it('builds a batch entry, keeping previous values when the candidate has none', () => {
    expect(toBatchEntry(cand({}), 'ent-4')).toEqual({
      entityId: 'ent-4',
      role: 'rey',
      description: 'd',
      state: '',
    });
    expect(
      toBatchEntry(cand({ role: '', description: '' }), 'ent-1', {
        entityId: 'ent-1',
        role: 'old',
        description: 'od',
        state: 'vivo',
      }),
    ).toEqual({
      entityId: 'ent-1',
      role: 'old',
      description: 'od',
      state: 'vivo',
    });
  });
});
