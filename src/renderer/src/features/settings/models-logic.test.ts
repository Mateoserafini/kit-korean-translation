import { describe, expect, it } from 'vitest';
import type { AvailableModel, ProjectConfig } from '@core/index';
import {
  FALLBACK_NONE,
  MODEL_OTHER,
  accountModelsError,
  fallbackChoices,
  formStateFor,
  levelChoices,
  levelLabel,
  modelChoices,
  priceText,
  recommendedState,
  validateTaskForm,
  withTaskModel,
} from './models-logic';

const DAY = new Date('2026-12-25T12:00:00Z');
const account = (id: string): AvailableModel => ({
  id,
  displayName: id,
  inputTokenLimit: null,
  outputTokenLimit: null,
  thinking: true,
});
const config = (over: Partial<ProjectConfig> = {}): ProjectConfig => ({
  model: 'gemini-4-hydrogen',
  chunkSize: 5,
  batchSize: 25,
  ...over,
});

describe('priceText', () => {
  it('formats the price per million in es-AR', () => {
    expect(priceText('gemini-helium', DAY)).toBe('USD 1,50 de entrada y 7,50 de salida por millón');
    expect(priceText('gemini-3.5-flash-lite', DAY)).toBe(
      'USD 0,30 de entrada y 2,50 de salida por millón',
    );
  });
  it('uses the price valid on the date', () => {
    expect(priceText('gemini-3.8-flash', DAY)).toContain('0,75');
    expect(priceText('gemini-3.8-flash', new Date('2027-01-02T00:00:00Z'))).toContain('1,50');
  });
  it('says the price is unknown for catalog models without one and for models outside it', () => {
    expect(priceText('gemini-3.6-flash', DAY)).toBe('precio desconocido');
    expect(priceText('gemini-9', DAY)).toBe('sin precio conocido');
  });
});

describe('modelChoices', () => {
  it('lists the whole catalog with price, paid-only mark and the recommended badge of the task', () => {
    const choices = modelChoices('extraction', null, DAY);
    const helium = choices.find((c) => c.id === 'gemini-helium')!;
    expect(helium.text).toContain('USD 1,50 de entrada');
    expect(helium.text.endsWith('(recomendado)')).toBe(true);
    const carbon = choices.find((c) => c.id === 'gemini-4-carbon')!;
    expect(carbon.text).toContain('solo de pago');
    expect(carbon.text).not.toContain('recomendado');
    expect(choices.find((c) => c.id === 'gemini-3.6-flash')!.text).toContain('precio desconocido');
  });
  it('merges the account models that are not in the catalog, once, as "sin precio conocido"', () => {
    const choices = modelChoices(
      'translation',
      [account('gemini-helium'), account('gemini-x'), account('gemini-x')],
      DAY,
    );
    expect(choices.filter((c) => c.id === 'gemini-helium')).toHaveLength(1);
    const extra = choices.filter((c) => c.id === 'gemini-x');
    expect(extra).toHaveLength(1);
    expect(extra[0]!.text).toBe('gemini-x: sin precio conocido');
  });
});

describe('fallbackChoices', () => {
  it('has "Sin respaldo" first, marks the recommended fallback and leaves the primary out', () => {
    const choices = fallbackChoices('extraction', null, 'gemini-helium', DAY);
    expect(choices[0]).toEqual({ id: FALLBACK_NONE, text: 'Sin respaldo' });
    expect(choices.some((c) => c.id === 'gemini-helium')).toBe(false);
    expect(choices.find((c) => c.id === 'gemini-4-hydrogen')!.text).toContain('(recomendado)');
  });
});

describe('levelChoices', () => {
  it('follows the catalog and offers the five levels for unknown models', () => {
    expect(levelChoices('gemini-4-hydrogen').map((l) => l.id)).toEqual([
      'low',
      'medium',
      'high',
      'xhigh',
    ]);
    expect(levelChoices('gemini-9')).toHaveLength(5);
  });
  it('names the levels in Spanish', () => {
    expect(levelLabel('minimal')).toBe('Mínimo');
    expect(levelLabel('xhigh')).toBe('Muy alto');
  });
});

describe('formStateFor', () => {
  it('shows a legacy model with the recommended level of the task when supported', () => {
    expect(formStateFor(config(), 'translation', null)).toEqual({
      model: 'gemini-4-hydrogen',
      customModel: '',
      fallback: FALLBACK_NONE,
      customFallback: '',
      level: 'low',
    });
  });
  it('shows the explicit models of the task, with a model outside the choices as "Otro"', () => {
    const cfg = config({
      models: {
        extraction: { model: 'my-model', fallback: 'gemini-helium', thinkingLevel: 'high' },
      },
    });
    expect(formStateFor(cfg, 'extraction', null)).toEqual({
      model: MODEL_OTHER,
      customModel: 'my-model',
      fallback: 'gemini-helium',
      customFallback: '',
      level: 'high',
    });
  });
  it('falls back to the model default level when the legacy model lacks the recommended one', () => {
    expect(formStateFor(config({ model: 'gemini-9' }), 'extraction', null).level).toBe('medium');
  });
});

describe('recommendedState', () => {
  it('fills Helium, its level and the Hydrogen fallback', () => {
    expect(recommendedState('translation')).toEqual({
      model: 'gemini-helium',
      customModel: '',
      fallback: 'gemini-4-hydrogen',
      customFallback: '',
      level: 'low',
    });
    expect(recommendedState('extraction').level).toBe('medium');
  });
});

describe('validateTaskForm', () => {
  const base = recommendedState('extraction');
  it('accepts a catalog choice and builds the task model', () => {
    expect(validateTaskForm(base)).toEqual({
      ok: true,
      value: { model: 'gemini-helium', fallback: 'gemini-4-hydrogen', thinkingLevel: 'medium' },
    });
  });
  it('omits the fallback when there is none', () => {
    expect(validateTaskForm({ ...base, fallback: FALLBACK_NONE })).toEqual({
      ok: true,
      value: { model: 'gemini-helium', thinkingLevel: 'medium' },
    });
  });
  it('validates a custom id: not empty, no spaces', () => {
    expect(validateTaskForm({ ...base, model: MODEL_OTHER, customModel: ' ' })).toEqual({
      ok: false,
      errors: { model: 'El modelo no puede estar vacío.' },
    });
    expect(validateTaskForm({ ...base, model: MODEL_OTHER, customModel: 'a b' })).toEqual({
      ok: false,
      errors: { model: 'El modelo no puede contener espacios.' },
    });
    expect(validateTaskForm({ ...base, model: MODEL_OTHER, customModel: ' my-model ' })).toEqual({
      ok: true,
      value: { model: 'my-model', fallback: 'gemini-4-hydrogen', thinkingLevel: 'medium' },
    });
  });
  it('validates a custom fallback with the same rules', () => {
    expect(validateTaskForm({ ...base, fallback: MODEL_OTHER, customFallback: '' })).toEqual({
      ok: false,
      errors: { fallback: 'El modelo no puede estar vacío.' },
    });
  });
  it('rejects a fallback equal to the primary, also when typed as custom', () => {
    const message = 'El respaldo debe ser distinto del modelo principal.';
    expect(validateTaskForm({ ...base, fallback: 'gemini-helium' })).toEqual({
      ok: false,
      errors: { fallback: message },
    });
    expect(
      validateTaskForm({ ...base, fallback: MODEL_OTHER, customFallback: 'gemini-helium' }),
    ).toEqual({ ok: false, errors: { fallback: message } });
  });
  it('rejects a level the catalog says the model does not support', () => {
    expect(
      validateTaskForm({
        ...base,
        model: 'gemini-4-hydrogen',
        fallback: FALLBACK_NONE,
        level: 'minimal',
      }),
    ).toEqual({
      ok: false,
      errors: { level: 'Este modelo no admite el nivel de razonamiento elegido.' },
    });
  });
});

describe('withTaskModel', () => {
  it('replaces only the task and keeps the other fields and the other task', () => {
    const cfg = config({
      translation: { outputDir: 'TRANSLATED_ES', spanishTitle: 'X' },
      models: { translation: { model: 'gemini-helium' } },
    });
    const next = withTaskModel(cfg, 'extraction', { model: 'gemini-helium', thinkingLevel: 'low' });
    expect(next).toEqual({
      ...cfg,
      models: {
        translation: { model: 'gemini-helium' },
        extraction: { model: 'gemini-helium', thinkingLevel: 'low' },
      },
    });
    expect(cfg.models).toEqual({ translation: { model: 'gemini-helium' } });
  });
});

describe('accountModelsError', () => {
  it('passes the Spanish error through', () => {
    expect(accountModelsError({ ok: false, error: 'Falta la clave de API.' })).toBe(
      'Falta la clave de API.',
    );
    expect(accountModelsError({ ok: true, models: [] })).toBeNull();
  });
});
