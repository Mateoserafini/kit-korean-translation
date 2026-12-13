import { describe, expect, it } from 'vitest';
import { errorMessage } from './errors';

describe('errorMessage', () => {
  it('strips the IPC wrapper', () => {
    const e = new Error("Error invoking remote method 'project:open': Error: Carpeta inválida");
    expect(errorMessage(e)).toBe('Carpeta inválida');
  });
  it('keeps plain errors and stringifies other values', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('texto')).toBe('texto');
  });
});
