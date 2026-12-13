import { describe, expect, it } from 'vitest';
import { registry } from './fixtures';
import { buildExtractionPrompt } from './prompt';

const input = {
  styleGuide: '# Guía\n- Nim se conserva',
  registry,
  presentEntityIds: ['ent-1'],
  batchSnapshot: {
    batchId: 1,
    fromChapter: 1,
    toChapter: 25,
    status: 'open' as const,
    summary: '',
    entries: [
      { entityId: 'ent-1', role: 'protagonista', description: 'un chico', state: 'vivo' },
      { entityId: 'ent-2', role: 'RIAN-ROLE', description: 'x', state: 'y' },
    ],
    newEntityIds: [],
  },
  chapters: [
    { number: 3, text: '시로네가 말했다.' },
    { number: 4, text: '리안은 웃었다.' },
  ],
};

describe('buildExtractionPrompt', () => {
  const out = buildExtractionPrompt(input);

  it('puts the style guide and the "only news" rule in the system instruction', () => {
    expect(out.systemInstruction).toContain('SOLO NOVEDADES');
    expect(out.systemInstruction).toContain('Nim se conserva');
    expect(out.systemInstruction).toContain('cita textual EN COREANO');
    expect(out.systemInstruction).toContain('no son entidades');
  });
  it('restricts entities to proper names and puts surname forms in variants', () => {
    const s = out.systemInstruction;
    expect(s).toContain('nombre propio');
    expect(s).toContain('palabras comunes');
    expect(s).toContain('rutinas');
    expect(s).toContain('el más corto');
    expect(s).toContain('hangulVariants');
    expect(s).toContain('newVariants');
    expect(s).toContain('no inventes variantes');
    expect(s).toContain('que el revisor decida');
  });
  it('lists ALL known entities as compact index lines', () => {
    for (const l of [
      '시로네 | Shirone | character',
      '리안 | Rian | character',
      '윈드 커터 | Wind Cutter | skill',
    ]) {
      expect(out.userContent).toContain(l);
    }
  });
  it('gives context only for present entities', () => {
    expect(out.userContent).toContain(
      '시로네 (variantes: 시론) | rol: protagonista | descripción: un chico | estado: vivo',
    );
    expect(out.userContent).not.toContain('RIAN-ROLE');
  });
  it('separates chapters', () => {
    expect(out.userContent).toContain(
      '[Capítulo 3]\n시로네가 말했다.\n\n[Capítulo 4]\n리안은 웃었다.',
    );
  });
  it('has a stable shape', () => {
    expect(out.userContent).toMatchInlineSnapshot(`
      "# Entidades conocidas (hangul | nameEs | type)

      시로네 | Shirone | character
      리안 | Rian | character
      윈드 커터 | Wind Cutter | skill

      # Contexto actual de las entidades presentes en estos capítulos

      시로네 (variantes: 시론) | rol: protagonista | descripción: un chico | estado: vivo

      # Capítulos

      [Capítulo 3]
      시로네가 말했다.

      [Capítulo 4]
      리안은 웃었다."
    `);
  });
  it('is deterministic and works without snapshot', () => {
    expect(buildExtractionPrompt(input)).toEqual(out);
    const bare = buildExtractionPrompt({ ...input, batchSnapshot: undefined });
    expect(bare.userContent).toContain('시로네 (variantes: 시론) | sin contexto previo');
  });
});
