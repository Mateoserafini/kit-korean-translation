import { describe, expect, it } from 'vitest';
import { entity, registry } from './fixtures';
import { applySeen, scanChunk } from './scan';

describe('scanChunk', () => {
  const chapters = [
    { number: 3, text: '시로네가 말했다. 윈드 커터를 썼다.' },
    { number: 4, text: '시로네는 웃었다. 시론의 검.' },
    { number: 5, text: '아무도 없었다.' },
  ];
  it('finds particle-suffixed occurrences and variants per chapter', () => {
    expect(scanChunk(chapters, registry)).toEqual([
      { entityId: 'ent-1', chapters: [3, 4] },
      { entityId: 'ent-3', chapters: [3] },
    ]);
  });
  it('returns nothing when no entity appears', () => {
    expect(scanChunk([{ number: 1, text: '없음' }], registry)).toEqual([]);
  });
});

describe('applySeen', () => {
  it('merges chaptersSeen sorted and unique, locked entities included, without mutating', () => {
    const before = JSON.stringify(registry);
    const next = applySeen(registry, [
      { entityId: 'ent-1', chapters: [4, 3, 1] },
      { entityId: 'ent-3', chapters: [3] },
    ]);
    expect(next.entities[0]!.chaptersSeen).toEqual([1, 3, 4]);
    expect(next.entities[2]!.chaptersSeen).toEqual([3]);
    expect(next.entities[1]).toBe(registry.entities[1]);
    expect(JSON.stringify(registry)).toBe(before);
    expect(next).not.toBe(registry);
  });
  it('keeps unrelated entities as they are', () => {
    const r = {
      version: 1 as const,
      entities: [entity({ id: 'ent-9', hangul: '가나다', nameEs: 'X' })],
    };
    expect(applySeen(r, [])).toEqual(r);
  });
});
