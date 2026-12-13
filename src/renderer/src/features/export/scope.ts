import type { ExportScope, Glossary } from '@core/index';
import { TYPE_ORDER } from '@core/index';
import type { EntityType } from '@core/index';

export type ScopeMode = 'batch' | 'untilChapter';

export type ChapterInput = { ok: true; chapter: number } | { ok: false; message: string };

/** Validates the "hasta el capítulo X" field against the first and last chapter of the novel. */
export function parseChapterInput(raw: string, bounds: { min: number; max: number }): ChapterInput {
  const text = raw.trim();
  if (text === '') return { ok: false, message: 'Escribe un número de capítulo.' };
  if (!/^\d+$/.test(text)) return { ok: false, message: 'Debe ser un número entero.' };
  const chapter = Number(text);
  if (chapter < bounds.min || chapter > bounds.max) {
    return { ok: false, message: `Debe estar entre ${bounds.min} y ${bounds.max}.` };
  }
  return { ok: true, chapter };
}

/** Scope from the form, or null while the form is incomplete or invalid. */
export function toScope(
  mode: ScopeMode,
  batchId: number | null,
  chapter: ChapterInput,
): ExportScope | null {
  if (mode === 'batch') return batchId === null ? null : { kind: 'batch', batchId };
  return chapter.ok ? { kind: 'untilChapter', chapter: chapter.chapter } : null;
}

export interface GlossarySummary {
  total: number;
  byType: { type: EntityType; count: number }[];
  warnings: string[];
}

/** Counts per type (only types that have entries, in export order) and the glossary warnings. */
export function summarizeGlossary(glossary: Glossary): GlossarySummary {
  return {
    total: glossary.entries.length,
    byType: TYPE_ORDER.map((type) => ({
      type,
      count: glossary.entries.filter((e) => e.type === type).length,
    })).filter((x) => x.count > 0),
    warnings: glossary.warnings,
  };
}
