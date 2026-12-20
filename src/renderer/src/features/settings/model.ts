import type { ProjectConfig } from '@core/index';

export type ModelInput = { ok: true; model: string } | { ok: false; message: string };

export function parseModel(raw: string): ModelInput {
  const model = raw.trim();
  if (model === '') return { ok: false, message: 'El modelo no puede estar vacío.' };
  if (/\s/.test(model)) return { ok: false, message: 'El modelo no puede contener espacios.' };
  return { ok: true, model };
}

/** Same config with another model; chunk and batch sizes are never changed from the UI. */
export const withModel = (config: ProjectConfig, model: string): ProjectConfig => ({
  ...config,
  model,
});

export const RESET_WORD = 'REINICIAR';

/** The reset moves the user's data: it needs the word typed, not just a click. */
export const isResetConfirmed = (text: string): boolean => text.trim() === RESET_WORD;
