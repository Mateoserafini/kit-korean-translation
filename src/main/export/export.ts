import { basename } from 'node:path';
import { z } from 'zod';
import {
  buildGlossary,
  exportFileName,
  toJson,
  toMarkdown,
  type ExportScope,
  type Glossary,
} from '@core/index';
import { listBatches, readEntities } from '../storage';

export const ExportScopeInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('batch'), batchId: z.number().int().positive() }),
  z.object({ kind: z.literal('untilChapter'), chapter: z.number().int().nonnegative() }),
]) satisfies z.ZodType<ExportScope>;

export const ExportFormat = z.enum(['json', 'md']);
export type ExportFormat = z.infer<typeof ExportFormat>;

/** Glossary as of `scope`, built from the stored registry and batch snapshots. */
export async function previewGlossary(novelDir: string, scope: ExportScope): Promise<Glossary> {
  const [registry, batches] = await Promise.all([readEntities(novelDir), listBatches(novelDir)]);
  return buildGlossary(registry, batches, scope);
}

/** File name and UTF-8 content of the export; the novel title is the folder name. */
export async function renderExport(
  novelDir: string,
  scope: ExportScope,
  format: ExportFormat,
): Promise<{ fileName: string; content: string }> {
  const glossary = await previewGlossary(novelDir, scope);
  const title = basename(novelDir);
  return {
    fileName: exportFileName(title, scope, format),
    content: format === 'json' ? toJson(glossary) : toMarkdown(glossary, { title }),
  };
}
