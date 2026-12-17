import { describe, expect, it } from 'vitest';
import {
  parseKoreanArc,
  cleanArcTitle,
  parseSpanishFileName,
  translationFileName,
  translationHeader,
} from './filenames';

describe('parseKoreanArc', () => {
  it.each([
    ['Chapter - 1 - 마법을 만나다 (1) 4.txt', { arcKo: '마법을 만나다', part: 1 }],
    ['Chapter - 1007 - 투쟁의 시대(4).txt', { arcKo: '투쟁의 시대', part: 4 }],
    ['Chapter - 1012 - 악의 역습⑴.txt', { arcKo: '악의 역습', part: 1 }],
    ['Chapter - 1013 - 악의 역습⑵.txt', { arcKo: '악의 역습', part: 2 }],
    ['Chapter - 1001 - 무한이란(3.txt', { arcKo: '무한이란', part: 3 }],
    ['Chapter - 5 - 새로운 시작.txt', { arcKo: '새로운 시작' }],
  ])('%s', (name, expected) => {
    const parsed = parseKoreanArc(name);
    expect(parsed).toEqual(expected);
    expect(parsed && 'part' in parsed && parsed.part === undefined).toBe(false);
  });
  it('returns null when the name is not a chapter file', () => {
    expect(parseKoreanArc('notes.txt')).toBeNull();
  });
});

describe('Spanish names', () => {
  it('parses a plain arc with a part', () => {
    expect(
      parseSpanishFileName('Shirone el Mago Infinito - Avance forzoso (4) - Cap 0149.txt'),
    ).toEqual({
      title: 'Shirone el Mago Infinito',
      arcEs: 'Avance forzoso',
      part: 4,
      chapter: 149,
    });
  });
  it('parses an arc that starts with a number', () => {
    expect(
      parseSpanishFileName(
        'Shirone el Mago Infinito - 1. La misericordia de dios (5) - Cap 0200.txt',
      ),
    ).toEqual({
      title: 'Shirone el Mago Infinito',
      arcEs: '1. La misericordia de dios',
      part: 5,
      chapter: 200,
    });
  });
  it('parses a name without part', () => {
    expect(parseSpanishFileName('Título - Arco - Cap 0007.txt')).toEqual({
      title: 'Título',
      arcEs: 'Arco',
      chapter: 7,
    });
  });
  it('returns null when the name does not match', () => {
    expect(parseSpanishFileName('Chapter - 1 - x.txt')).toBeNull();
    expect(parseSpanishFileName('Título - Arco - Cap 7.md')).toBeNull();
    expect(parseSpanishFileName('Cap 0007.txt')).toBeNull();
  });
  it('round-trips through translationFileName', () => {
    const withPart = {
      title: 'Shirone el Mago Infinito',
      arcEs: 'Avance forzoso',
      part: 4,
      chapter: 149,
    };
    expect(translationFileName(withPart)).toBe(
      'Shirone el Mago Infinito - Avance forzoso (4) - Cap 0149.txt',
    );
    expect(parseSpanishFileName(translationFileName(withPart))).toEqual(withPart);
    const noPart = { title: 'T', arcEs: 'Arco', chapter: 12345 };
    expect(translationFileName(noPart)).toBe('T - Arco - Cap 12345.txt');
    expect(parseSpanishFileName(translationFileName(noPart))).toEqual(noPart);
  });
  it('removes characters Windows does not allow in file names', () => {
    const name = translationFileName({
      title: 'T',
      arcEs: 'Arco: ¿el "fin"? <1>/2|3*',
      chapter: 1,
    });
    expect(name).not.toMatch(/[<>:"/\\|?*]/);
    expect(name.endsWith(' - Cap 0001.txt')).toBe(true);
    expect(parseSpanishFileName(name)?.chapter).toBe(1);
  });
});

describe('translationHeader', () => {
  it('writes [N] Arc (Part)', () => {
    expect(translationHeader(149, 'Avance forzoso', 4)).toBe('[149] Avance forzoso (4)');
  });
  it('omits the part when there is none', () => {
    expect(translationHeader(7, 'Arco')).toBe('[7] Arco');
  });
});

describe('verifier advisories', () => {
  it('parses a translation whose extension is upper case', () => {
    expect(parseSpanishFileName('T - Viejo (1) - Cap 0001.TXT')).toMatchObject({
      title: 'T',
      arcEs: 'Viejo',
      part: 1,
      chapter: 1,
    });
  });

  it('cleans a model arc title of path separators and control characters', () => {
    expect(cleanArcTitle('../../evil\\x', '무한이란')).toBe('evilx');
    expect(cleanArcTitle('  Avance\u0000 forzoso  ', '무한이란')).toBe('Avance forzoso');
    expect(cleanArcTitle('Espera...', '무한이란')).toBe('Espera...');
    expect(cleanArcTitle(' /\\ ', '무한이란')).toBe('무한이란');
  });
});
