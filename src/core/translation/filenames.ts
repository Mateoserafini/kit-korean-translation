export interface KoreanArc {
  arcKo: string;
  part?: number;
}

const KOREAN_NAME = /^Chapter - \d+ - (.*?)(?:\.txt)?$/i;
/** A trailing ` 4` after a part marker is a copy suffix (`... (1) 4.txt`). */
const COPY_SUFFIX = /^(.*[)）\u2474-\u2487\u2460-\u2473])\s+\d+$/;
/** `(3)`, `(3` (malformed) or full-width parentheses. */
const PAREN_PART = /^(.*?)\s*[(（](\d+)[)）]?$/;
/** ⑴..⒇ (parenthesized) and ①..⑳ (circled) digits. */
const CIRCLED_PART = /^(.*?)\s*([\u2474-\u2487\u2460-\u2473])$/;

/** Arc title (Korean) and part of a `Chapter - N - <arc> (<part>).txt` file name; null when it is not a chapter file. */
export function parseKoreanArc(filename: string): KoreanArc | null {
  const named = KOREAN_NAME.exec(filename);
  if (!named) return null;
  let rest = named[1]!.trim();
  const copy = COPY_SUFFIX.exec(rest);
  if (copy) rest = copy[1]!.trim();
  const paren = PAREN_PART.exec(rest);
  if (paren) return { arcKo: paren[1]!.trim(), part: Number(paren[2]) };
  const circled = CIRCLED_PART.exec(rest);
  if (circled) {
    const code = circled[2]!.charCodeAt(0);
    const part = code >= 0x2474 ? code - 0x2473 : code - 0x245f;
    return { arcKo: circled[1]!.trim(), part };
  }
  return { arcKo: rest };
}

export interface SpanishFileName {
  title: string;
  arcEs: string;
  part?: number;
  chapter: number;
}

const SPANISH_NAME = /^(.+?) - (.+) - Cap (\d+)\.txt$/i;
const ARC_PART = /^(.*?) \((\d+)\)$/;

/** Parses `<Título> - <Arco> (<Parte>) - Cap NNNN.txt`; null when the name does not match. */
export function parseSpanishFileName(name: string): SpanishFileName | null {
  const m = SPANISH_NAME.exec(name);
  if (!m) return null;
  const chapter = Number(m[3]);
  if (!Number.isSafeInteger(chapter)) return null;
  const withPart = ARC_PART.exec(m[2]!);
  return {
    title: m[1]!,
    arcEs: withPart ? withPart[1]!.trim() : m[2]!,
    ...(withPart && { part: Number(withPart[2]) }),
    chapter,
  };
}

/** Drops the characters Windows forbids in file names and tidies the spaces. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g;

/**
 * Cleans an arc title proposed by the model before it reaches arcs.json, the header and the file name:
 * drops control characters, path separators and leading dots; falls back to the Korean arc when empty.
 */
export function cleanArcTitle(title: string, fallback: string): string {
  const cleaned = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\\/]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim();
  return cleaned || fallback;
}

function safeName(text: string): string {
  return text
    .replace(FORBIDDEN, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

/** `<Título> - <Arco> (<Parte>) - Cap NNNN.txt` (chapter padded to 4 digits). */
export function translationFileName(info: SpanishFileName): string {
  const arc = safeName(info.arcEs);
  const part = info.part === undefined ? '' : ` (${info.part})`;
  return `${safeName(info.title)} - ${arc}${part} - Cap ${String(info.chapter).padStart(4, '0')}.txt`;
}

/** First line of a translated chapter: `[N] Arco (Parte)`. */
export function translationHeader(chapter: number, arcEs: string, part?: number): string {
  return `[${chapter}] ${arcEs}${part === undefined ? '' : ` (${part})`}`;
}
