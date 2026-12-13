import { describe, expect, it } from 'vitest';
import { batchFileName, parseChapterNumber, planChapters, runFileName } from './chapters';

const opts = { chunkSize: 5, batchSize: 25 };
const names = (ns: number[]) => ns.map((n) => `Chapter - ${n} - 제목 (1) 4.txt`);

describe('parseChapterNumber', () => {
  it('parses the real examples', () => {
    expect(parseChapterNumber('Chapter - 1 - 마법을 만나다 (1) 4.txt')).toBe(1);
    expect(parseChapterNumber('Chapter - 1001 - 무한이란(3.txt')).toBe(1001);
  });
  it('returns null for non-matching names', () => {
    expect(parseChapterNumber('notes.txt')).toBeNull();
    expect(parseChapterNumber('Chapter 5 - x.txt')).toBeNull();
    expect(parseChapterNumber('Chapter - x - y.txt')).toBeNull();
    expect(parseChapterNumber('Chapter - 5.txt')).toBeNull();
    expect(parseChapterNumber('1 - Chapter - 5 - y.txt')).toBeNull();
    expect(parseChapterNumber('')).toBeNull();
  });
});

describe('planChapters', () => {
  it('orders numerically, not lexicographically', () => {
    const plan = planChapters(names([1000, 100, 10, 1]), opts);
    expect(plan.chapters.map((c) => c.number)).toEqual([1, 10, 100, 1000]);
  });
  it('ignores non-matching files', () => {
    const plan = planChapters([...names([2, 1]), 'readme.md', 'Chapter - x - a.txt'], opts);
    expect(plan.chapters.map((c) => c.number)).toEqual([1, 2]);
  });
  it('rejects duplicate chapter numbers with a clear error', () => {
    expect(() => planChapters(['Chapter - 7 - a.txt', 'Chapter - 7 - b.txt'], opts)).toThrow(
      /Duplicate chapter number 7/,
    );
  });
  it('returns an empty plan for no chapters', () => {
    expect(planChapters([], opts).batches).toEqual([]);
  });
  it('rejects invalid sizes', () => {
    expect(() => planChapters(names([1]), { chunkSize: 0, batchSize: 25 })).toThrow();
  });
  it('plans 1277 chapters into 52 batches', () => {
    const all = Array.from({ length: 1277 }, (_, i) => i + 1);
    const plan = planChapters(names(all).reverse(), opts);
    expect(plan.batches).toHaveLength(52);
    const first = plan.batches[0]!;
    expect(first.id).toBe(1);
    expect([first.fromChapter, first.toChapter]).toEqual([1, 25]);
    expect(first.chunks).toHaveLength(5);
    expect(first.chunks[0]!.id).toBe(1);
    expect([first.chunks[1]!.fromChapter, first.chunks[1]!.toChapter]).toEqual([6, 10]);
    const last = plan.batches[51]!;
    expect(last.id).toBe(52);
    expect([last.fromChapter, last.toChapter]).toEqual([1276, 1277]);
    expect(last.chunks).toHaveLength(1);
    expect(last.chunks[0]!.chapters.map((c) => c.number)).toEqual([1276, 1277]);
    expect(plan.batches.reduce((n, b) => n + b.chunks.length, 0)).toBe(51 * 5 + 1);
  });
  it('makes a shorter last chunk', () => {
    const plan = planChapters(names([1, 2, 3, 4, 5, 6, 7]), opts);
    const chunks = plan.batches[0]!.chunks;
    expect(chunks.map((c) => c.chapters.length)).toEqual([5, 2]);
    expect(chunks[1]!.id).toBe(2);
  });
});

describe('file names', () => {
  it('formats batch and run file names', () => {
    expect(batchFileName(1)).toBe('batch_01.json');
    expect(batchFileName(52)).toBe('batch_52.json');
    expect(batchFileName(100)).toBe('batch_100.json');
    expect(runFileName(1)).toBe('0001.json');
    expect(runFileName(255)).toBe('0255.json');
  });
});
