import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE_GUIDE } from './styleGuide';

describe('DEFAULT_STYLE_GUIDE', () => {
  it('keeps Sunbae, Nim and Noona and adapts the rest', () => {
    for (const w of ['Sunbae', 'Nim', 'Noona', 'Hyung', 'Oppa', 'Unnie', 'Ahjussi']) {
      expect(DEFAULT_STYLE_GUIDE).toContain(w);
    }
  });
  it('covers names, skills and the heading format', () => {
    expect(DEFAULT_STYLE_GUIDE).toContain('시로네');
    expect(DEFAULT_STYLE_GUIDE).toContain('[N] Nombre del Arco (Parte)');
  });
});
