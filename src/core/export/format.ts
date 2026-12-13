import type { EntityType } from '../schemas';
import { TYPE_ORDER, type ExportScope, type Glossary, type GlossaryEntry } from './glossary';

function entryJson(e: GlossaryEntry) {
  return {
    type: e.type,
    hangul: e.hangul,
    hangulVariants: e.hangulVariants,
    nameEs: e.nameEs,
    fullNameEs: e.fullNameEs,
    translationType: e.translationType,
    role: e.role,
    description: e.description,
    firstSeenChapter: e.firstSeenChapter,
  };
}

/** Pretty JSON with a fixed key order. Warnings are not exported. */
export function toJson(glossary: Glossary): string {
  return JSON.stringify(
    {
      scope:
        glossary.scope.kind === 'batch'
          ? { kind: 'batch', batchId: glossary.scope.batchId }
          : { kind: 'untilChapter', chapter: glossary.scope.chapter },
      batchId: glossary.batchId,
      toChapter: glossary.toChapter,
      summary: glossary.summary,
      entities: glossary.entries.map(entryJson),
    },
    null,
    2,
  );
}

const SECTION: Record<EntityType, string> = {
  character: 'Personajes',
  skill: 'Habilidades',
  place: 'Lugares',
  term: 'Términos',
};

function cell(s: string | undefined): string {
  return (s ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

/** Spanish Markdown: one table per type, `Hangul | Español | Nombre completo | Rol`. */
export function toMarkdown(glossary: Glossary, opts: { title: string }): string {
  const lines = [`# ${opts.title}`, ''];
  lines.push(
    glossary.scope.kind === 'batch'
      ? `Glosario del lote ${glossary.scope.batchId} (hasta el capítulo ${glossary.toChapter}).`
      : `Glosario hasta el capítulo ${glossary.scope.chapter}.`,
    '',
  );
  if (glossary.summary) lines.push('## Resumen del lote', '', glossary.summary.trim(), '');
  for (const type of TYPE_ORDER) {
    const rows = glossary.entries.filter((e) => e.type === type);
    if (rows.length === 0) continue;
    lines.push(
      `## ${SECTION[type]}`,
      '',
      '| Hangul | Español | Nombre completo | Rol |',
      '|---|---|---|---|',
    );
    for (const e of rows) {
      lines.push(
        `| ${cell(e.hangul)} | ${cell(e.nameEs)} | ${cell(e.fullNameEs)} | ${cell(e.role)} |`,
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

function slug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

/**
 * Windows-safe file name: `[titulo-]glosario-lote-03.json` or `[titulo-]glosario-hasta-cap-0250.md`.
 * The novel title is slugged (letters/digits/hyphens) and omitted when nothing usable remains.
 */
export function exportFileName(
  novelTitle: string,
  scope: ExportScope,
  format: 'json' | 'md',
): string {
  const part =
    scope.kind === 'batch'
      ? `lote-${String(scope.batchId).padStart(2, '0')}`
      : `hasta-cap-${String(scope.chapter).padStart(4, '0')}`;
  const prefix = slug(novelTitle);
  return `${prefix ? `${prefix}-` : ''}glosario-${part}.${format}`;
}
