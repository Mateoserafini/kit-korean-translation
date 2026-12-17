import { buildGlossary, type GlossaryEntry } from '../export/glossary';
import type { BatchSnapshot, EntityRegistry, EntityType } from '../schemas';

const TYPE_LABEL: Record<EntityType, string> = {
  character: 'personaje',
  skill: 'habilidad',
  place: 'lugar',
  term: 'término',
};

/** One compact line per entry: `hangul / variantes → nombre (completo: ...) | tipo | rol`. */
export function formatGlossary(entries: readonly GlossaryEntry[]): string {
  return entries
    .map((e) => {
      const forms = [e.hangul, ...e.hangulVariants].join(' / ');
      const full = e.fullNameEs ? ` (completo: ${e.fullNameEs})` : '';
      const role = e.role ? ` | ${e.role}` : '';
      return `${forms} → ${e.nameEs}${full} | ${TYPE_LABEL[e.type]}${role}`;
    })
    .join('\n');
}

/** Frozen glossary of a batch as compact lines (names resolved for that batch, spec §4b). */
export function glossaryForChapter(
  registry: EntityRegistry,
  batches: BatchSnapshot[],
  batchId: number,
): string {
  return formatGlossary(buildGlossary(registry, batches, { kind: 'batch', batchId }).entries);
}

const HEADER = /^\[\d+\]/;

/** Text without its `[N] Arco (Parte)` header line and the blank lines after it. */
function bodyOf(text: string): string {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0] !== undefined && HEADER.test(lines[0])) lines.shift();
  return lines.join('\n').trim();
}

function excerpt(body: string, maxChars: number): string {
  if (body.length <= maxChars) return body;
  const cut = body.slice(0, maxChars);
  const boundary = cut.lastIndexOf('\n');
  return (boundary > 0 ? cut.slice(0, boundary) : cut).trim();
}

/**
 * Tone samples: excerpts (body only, from the start) of the nearest translated chapters before `chapter`,
 * topped up with the nearest ones after it.
 */
export function pickStyleExamples(
  existing: readonly { chapter: number; text: string }[],
  chapter: number,
  options: { max?: number; maxChars?: number } = {},
): string[] {
  const { max = 2, maxChars = 3000 } = options;
  const previous = existing
    .filter((e) => e.chapter < chapter)
    .sort((a, b) => b.chapter - a.chapter)
    .slice(0, max)
    .reverse();
  const next = existing
    .filter((e) => e.chapter > chapter)
    .sort((a, b) => a.chapter - b.chapter)
    .slice(0, max - previous.length);
  return [...previous, ...next]
    .map((e) => excerpt(bodyOf(e.text), maxChars))
    .filter((t) => t !== '');
}

/** Last `lines` non-empty lines of a text, for continuity with the next chapter. */
export function tailOf(text: string, lines = 25): string {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(-lines)
    .join('\n');
}
