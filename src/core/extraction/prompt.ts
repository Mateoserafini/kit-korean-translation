import type { BatchSnapshot, EntityRegistry } from '../schemas';
import type { ChunkChapter } from './scan';

export interface ExtractionPromptInput {
  styleGuide: string;
  registry: EntityRegistry;
  presentEntityIds: readonly string[];
  batchSnapshot?: BatchSnapshot;
  chapters: readonly ChunkChapter[];
}

const INSTRUCTIONS = `Eres un asistente que arma el glosario de una novela web coreana.
Lee los capítulos y devuelve SOLO NOVEDADES respecto del índice de entidades conocidas:
- newEntities: entidades que no están en el índice (personajes, habilidades, lugares, términos), con su nombre en español, rol, descripción y una cita textual.
- newVariants: formas distintas en hangul de entidades que sí están en el índice.
- updatedRoles: entidades conocidas cuyo rol o descripción cambió en estos capítulos.
Para cada aparición incluye una cita textual EN COREANO, copiada tal cual del texto, con el número de capítulo.
Los honoríficos y apelativos no son entidades. No repitas lo que ya está en el índice sin cambios.
Respeta la guía de estilo.`;

/** Builds the extraction prompt (spec §3.3). Deterministic: same input, same output. */
export function buildExtractionPrompt(input: ExtractionPromptInput): {
  systemInstruction: string;
  userContent: string;
} {
  const { styleGuide, registry, presentEntityIds, batchSnapshot, chapters } = input;
  const systemInstruction = `${INSTRUCTIONS}\n\n# Guía de estilo\n\n${styleGuide.trim()}`;

  const index = registry.entities.map((e) => `${e.hangul} | ${e.nameEs} | ${e.type}`).join('\n');

  const present = new Set(presentEntityIds);
  const entries = new Map((batchSnapshot?.entries ?? []).map((e) => [e.entityId, e]));
  const context = registry.entities
    .filter((e) => present.has(e.id))
    .map((e) => {
      const entry = entries.get(e.id);
      const variants =
        e.hangulVariants.length > 0 ? ` (variantes: ${e.hangulVariants.join(', ')})` : '';
      const detail = entry
        ? `rol: ${entry.role} | descripción: ${entry.description} | estado: ${entry.state}`
        : 'sin contexto previo';
      return `${e.hangul}${variants} | ${detail}`;
    })
    .join('\n');

  const text = chapters.map((c) => `[Capítulo ${c.number}]\n${c.text.trim()}`).join('\n\n');

  const userContent = [
    '# Entidades conocidas (hangul | nameEs | type)',
    index || '(ninguna)',
    '# Contexto actual de las entidades presentes en estos capítulos',
    context || '(ninguna)',
    '# Capítulos',
    text,
  ].join('\n\n');

  return { systemInstruction, userContent };
}
