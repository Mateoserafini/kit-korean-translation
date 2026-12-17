import { describe, expect, it } from 'vitest';
import { buildTranslationPrompt, type TranslationPromptInput } from './prompt';

const input: TranslationPromptInput = {
  styleGuide: '# Guía\n- Nim se conserva',
  glossary: '시로네 → Shirone | personaje | protagonista',
  chapter: { number: 149, korean: '시로네가 말했다.', english: 'Shirone said.' },
  arcKo: '전진',
  part: 4,
  arcEs: 'Avance forzoso',
  previousTail: 'Última línea previa.',
  examples: ['—Hola —dijo ella.'],
};

describe('buildTranslationPrompt', () => {
  const out = buildTranslationPrompt(input);
  const s = out.systemInstruction;
  const u = out.userContent;

  it('is deterministic', () => {
    expect(buildTranslationPrompt(input)).toEqual(out);
  });
  it('states the style rules and includes the style guide', () => {
    expect(s).toContain('Traduce desde el coreano');
    expect(s).toContain('español neutro con tuteo');
    expect(s).toContain('—');
    expect(s).toContain('«»');
    expect(s).toContain('párrafos cortos');
    expect(s).toContain('Nim se conserva');
    expect(s).toContain('Sunbae');
    expect(s).toContain('Hyung');
    expect(s).toContain('sin notas del traductor');
    expect(s).toContain('sin omitir');
    expect(s).toMatch(/exactamente como (lo )?(indica|dice) el glosario/);
  });
  it('forbids archaisms and cliches with examples', () => {
    for (const bad of [
      'surgía de manera voluntaria',
      'semejante a una pelea de halcones',
      'silencio sepulcral',
      'en la penumbra del alba',
      'mancebo',
      'adusto',
      'proferir',
      'sin ambages',
    ]) {
      expect(s).toContain(bad);
    }
  });
  it('treats English only as a reference for meaning, never as the source', () => {
    expect(s).toContain('solo como referencia de sentido');
    expect(s).not.toMatch(/traduce (desde|del) (el )?inglés/i);
    expect(u).toContain('Shirone said.');
    expect(u.indexOf('Shirone said.')).toBeGreaterThan(u.indexOf('referencia de sentido'));
  });
  it('puts glossary, tone samples, continuity and chapter in the user content', () => {
    expect(u).toContain('시로네 → Shirone | personaje | protagonista');
    expect(u).toContain('muestra de tono');
    expect(u).toContain('no copies su contenido');
    expect(u).toContain('—Hola —dijo ella.');
    expect(u).toContain('para continuidad');
    expect(u).toContain('Última línea previa.');
    expect(u).toContain('시로네가 말했다.');
    expect(u).toContain('Capítulo 149');
  });
  it('tells the model to use the known Spanish arc title exactly', () => {
    expect(u).toContain('usa exactamente este título de arco: Avance forzoso');
    expect(u).toContain('전진');
    expect(u).toContain('Parte 4');
  });
  it('asks for a Spanish arc title when it is unknown', () => {
    const o = buildTranslationPrompt({ ...input, arcEs: undefined });
    expect(o.userContent).not.toContain('usa exactamente este título de arco');
    expect(o.userContent).toContain('propón un título de arco en español');
  });
  it('omits optional sections when absent', () => {
    const o = buildTranslationPrompt({
      ...input,
      chapter: { number: 1, korean: 'k' },
      previousTail: undefined,
      examples: [],
      part: undefined,
    });
    expect(o.userContent).not.toContain('para continuidad');
    expect(o.userContent).not.toContain('muestra de tono');
    expect(o.userContent).not.toContain('referencia de sentido');
    expect(o.userContent).not.toContain('Parte');
  });
});
