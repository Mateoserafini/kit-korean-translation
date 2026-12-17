export interface TranslationPromptInput {
  styleGuide: string;
  /** Compact glossary lines of the chapter's batch (see `glossaryForChapter`). */
  glossary: string;
  chapter: { number: number; korean: string; english?: string };
  arcKo: string;
  part?: number;
  /** Spanish arc title already known; the app's title always wins over the model's. */
  arcEs?: string;
  previousTail?: string;
  /** Excerpts of existing translations, for tone only. */
  examples: readonly string[];
}

const INSTRUCTIONS = `Eres un traductor literario de novelas web coreanas al español.
Traduce desde el coreano el capítulo que se te entrega, completo.

Fuente y fidelidad:
- Traduce desde el coreano. El texto en inglés, si se incluye, sirve solo como referencia de sentido para resolver dudas; nunca es la fuente.
- Traduce todo, sin omitir ni resumir nada: ni párrafos, ni diálogos, ni descripciones.
- Entrega el texto sin notas del traductor, sin comentarios ni aclaraciones entre paréntesis.

Estilo:
- Escribe en español neutro con tuteo (tú, no vos ni vosotros), contemporáneo y natural, como lo diría una persona al contar la historia.
- Diálogos con raya (—), sin comillas. Pensamientos del personaje entre «».
- Usa párrafos cortos y ritmo ágil; si el original es corto y seco, la traducción también.
- Natural, nunca rimbombante ni académico: evita las metáforas traducidas al pie de la letra, los arcaísmos y los clichés.
- No uses frases como "surgía de manera voluntaria", "semejante a una pelea de halcones" ni "silencio sepulcral", ni palabras o giros como "en la penumbra del alba", "mancebo", "adusto", "proferir" o "sin ambages". Di lo mismo con palabras de todos los días.

Honoríficos y apelativos:
- Conserva Sunbae, Nim y Noona.
- Adapta al contexto Hyung, Oppa, Unnie y Ahjussi de forma natural.

Nombres y términos:
- Usa nombres, habilidades, lugares y términos exactamente como lo indica el glosario (hangul → nombre en español); no inventes otras formas.

Salida (JSON):
- arcTitleEs: el título del arco en español.
- body: solo el texto traducido del capítulo, sin el encabezado "[N] Arco (Parte)" (lo agrega la aplicación).`;

/** Builds the chapter translation prompt (spec §4b). Deterministic: same input, same output. */
export function buildTranslationPrompt(input: TranslationPromptInput): {
  systemInstruction: string;
  userContent: string;
} {
  const { styleGuide, glossary, chapter, arcKo, part, arcEs, previousTail, examples } = input;
  const systemInstruction = `${INSTRUCTIONS}\n\n# Guía de estilo\n\n${styleGuide.trim()}`;

  const arc = `${arcKo}${part === undefined ? '' : `, Parte ${part}`}`;
  const arcLine =
    arcEs === undefined
      ? 'Todavía no hay título de arco en español: propón un título de arco en español, corto y natural, en arcTitleEs.'
      : `Para arcTitleEs usa exactamente este título de arco: ${arcEs}`;

  const sections = [
    `# Capítulo ${chapter.number}\n\nArco (coreano): ${arc}\n${arcLine}`,
    `# Glosario (úsalo exactamente)\n\n${glossary.trim()}`,
  ];
  if (examples.length > 0) {
    const samples = examples.map((e, i) => `## Muestra ${i + 1}\n\n${e.trim()}`).join('\n\n');
    sections.push(
      `# Fragmentos de muestra de tono\n\nSon traducciones ya hechas de esta novela. Ilustran solo el tono: no copies su contenido.\n\n${samples}`,
    );
  }
  if (previousTail !== undefined && previousTail.trim() !== '') {
    sections.push(`# Final del capítulo anterior (para continuidad)\n\n${previousTail.trim()}`);
  }
  if (chapter.english !== undefined) {
    sections.push(
      `# Texto en inglés (solo referencia de sentido; no es la fuente)\n\n${chapter.english.trim()}`,
    );
  }
  sections.push(`# Texto en coreano (fuente)\n\n${chapter.korean.trim()}`);
  return { systemInstruction, userContent: sections.join('\n\n') };
}
