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
- newEntities: entidades que no están en el índice, con su nombre en español, rol, descripción y una cita textual.
- newVariants: formas distintas en hangul de entidades que sí están en el índice, incluidas las formas con apellido.
- updatedRoles: entidades conocidas cuyo rol o descripción cambió en estos capítulos.

Qué extraer (sé estricto: ante la duda, no lo incluyas):
- Personajes: solo los que tienen nombre propio.
- Habilidades, hechizos o técnicas: solo las centrales, con nombre propio; no las subformas genéricas, salvo que tengan nombre y se repitan.
- Lugares: solo los que tienen nombre propio.
- Términos: solo los específicos del mundo de la novela y que probablemente se repitan (organizaciones, familias, rangos, sistemas de magia). Nunca palabras comunes, conceptos genéricos, objetos de una sola aparición ni rutinas.

Nombres en hangul:
- \`hangul\` es el más corto de los nombres con los que el texto se refiere a la entidad (por ejemplo 리안).
- Las formas con apellido (por ejemplo 오젠트 리안) van en \`hangulVariants\` de la entidad nueva (y el nombre completo en \`fullNameEs\`); si la entidad ya está en el índice, van en \`newVariants\`.
- Reutiliza los nombres del índice; no inventes variantes de escritura solo para distinguir dos entidades. Si dos formas en hangul podrían ser la misma persona, informa la nueva igualmente y deja que el revisor decida.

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
