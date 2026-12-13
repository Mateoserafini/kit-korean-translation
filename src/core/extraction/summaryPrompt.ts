import type { BatchSnapshot, EntityRegistry } from '../schemas';

export interface BatchSummaryPromptInput {
  styleGuide: string;
  registry: EntityRegistry;
  batch: BatchSnapshot;
  /** Summary of the previous (closed) batch, for continuity. Never a later one. */
  previousSummary?: string;
}

const INSTRUCTIONS = `Eres un asistente que resume un lote de capítulos de una novela web coreana para un glosario.
Escribe en español un resumen narrativo breve (un párrafo corto) de lo que ocurre en el lote, a partir de las entidades y roles que se te dan.
No incluyas spoilers de lo que ocurre después de este lote: no uses información que no esté en los datos recibidos.
Respeta la guía de estilo.`;

/** Builds the small summary call of "Cerrar lote" (spec §4). Deterministic: same input, same output. */
export function buildBatchSummaryPrompt(input: BatchSummaryPromptInput): {
  systemInstruction: string;
  userContent: string;
} {
  const { styleGuide, registry, batch, previousSummary } = input;
  const systemInstruction = `${INSTRUCTIONS}\n\n# Guía de estilo\n\n${styleGuide.trim()}`;
  const byId = new Map(registry.entities.map((e) => [e.id, e]));
  const debut = new Set(batch.newEntityIds);

  const entries = batch.entries
    .map((entry) => {
      const e = byId.get(entry.entityId);
      const name = e ? `${e.hangul} | ${e.nameEs}` : entry.entityId;
      const tag = debut.has(entry.entityId) ? ' (nueva)' : '';
      return `${name}${tag} | ${entry.role} | ${entry.description}`;
    })
    .join('\n');

  const userContent = [
    `# Lote ${batch.batchId}: capítulos ${batch.fromChapter} a ${batch.toChapter}`,
    ...(previousSummary?.trim() ? ['# Resumen del lote anterior', previousSummary.trim()] : []),
    '# Entidades del lote (hangul | nombre | rol | descripción)',
    entries || '(ninguna)',
  ].join('\n\n');

  return { systemInstruction, userContent };
}
