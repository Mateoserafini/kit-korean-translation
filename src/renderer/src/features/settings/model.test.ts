import { describe, expect, it } from 'vitest';
import { isResetConfirmed, parseModel } from './model';

describe('parseModel', () => {
  it('trims a valid model name', () => {
    expect(parseModel('  gemini-4-hydrogen ')).toEqual({ ok: true, model: 'gemini-4-hydrogen' });
  });
  it('rejects empty names and names with spaces', () => {
    expect(parseModel('  ')).toEqual({ ok: false, message: 'El modelo no puede estar vacío.' });
    expect(parseModel('a b')).toEqual({
      ok: false,
      message: 'El modelo no puede contener espacios.',
    });
  });
});

describe('isResetConfirmed', () => {
  it('accepts only the word REINICIAR, ignoring surrounding spaces', () => {
    expect(isResetConfirmed('REINICIAR')).toBe(true);
    expect(isResetConfirmed('  REINICIAR ')).toBe(true);
  });
  it('rejects anything else, including other letter cases', () => {
    for (const text of ['', 'reiniciar', 'REINICIA', 'REINICIAR YA', 'si']) {
      expect(isResetConfirmed(text)).toBe(false);
    }
  });
});
