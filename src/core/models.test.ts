import { describe, expect, it } from 'vitest';
import { costForModel, costUsd, priceFor } from './cost';
import { MODEL_CATALOG, RECOMMENDED, findModel, supportsThinkingLevel, taskModel } from './models';
import { ProjectConfig } from './schemas';

describe('MODEL_CATALOG', () => {
  it('lists the known models with confirmed prices', () => {
    const price = (id: string) => priceFor(id, '2026-12-19');
    expect(price('gemini-4-carbon')).toEqual({ inputPerMillion: 4, outputPerMillion: 20 });
    expect(price('gemini-4-neon')).toEqual({ inputPerMillion: 3, outputPerMillion: 15 });
    expect(price('gemini-helium')).toEqual({ inputPerMillion: 1.5, outputPerMillion: 7.5 });
    expect(price('gemini-4-hydrogen')).toEqual({ inputPerMillion: 1.5, outputPerMillion: 7.5 });
    expect(price('gemini-3.5-flash-lite')).toEqual({ inputPerMillion: 0.3, outputPerMillion: 2.5 });
  });

  it('marks Carbon and Neon as paid only', () => {
    expect(MODEL_CATALOG.filter((m) => m.paidOnly).map((m) => m.id)).toEqual([
      'gemini-4-carbon',
      'gemini-4-neon',
    ]);
  });

  it('has unique ids, a Spanish label and a default level the model supports', () => {
    const ids = MODEL_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODEL_CATALOG) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.thinkingLevels).toContain(m.defaultThinkingLevel);
    }
  });

  it('gives Hydrogen low..xhigh and the others minimal..xhigh', () => {
    expect(findModel('gemini-4-hydrogen')?.thinkingLevels).toEqual([
      'low',
      'medium',
      'high',
      'xhigh',
    ]);
    expect(findModel('gemini-helium')?.thinkingLevels).toEqual([
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
    ]);
  });

  it('lists the models without a known price as such', () => {
    expect(priceFor('gemini-3.6-flash', '2026-12-19')).toBeUndefined();
    expect(priceFor('gemini-3.1-flash-lite', '2026-12-19')).toBeUndefined();
  });

  it('recommends Helium with Hydrogen as fallback', () => {
    expect(RECOMMENDED).toEqual({
      extraction: {
        model: 'gemini-helium',
        thinkingLevel: 'medium',
        fallback: 'gemini-4-hydrogen',
      },
      translation: { model: 'gemini-helium', thinkingLevel: 'low', fallback: 'gemini-4-hydrogen' },
    });
    expect(findModel('gemini-helium')?.recommendedFor).toEqual(
      expect.arrayContaining(['extraction', 'translation']),
    );
    expect(findModel('gemini-4-hydrogen')?.recommendedFor).toContain('fallback');
    expect(findModel('gemini-3.5-flash-lite')?.recommendedFor).toContain('translation-cheap');
  });
});

describe('priceFor', () => {
  it('switches the price of gemini-3.8-flash on 2027-01-01', () => {
    const before = { inputPerMillion: 0.75, outputPerMillion: 3.75 };
    const after = { inputPerMillion: 1.5, outputPerMillion: 7.5 };
    expect(priceFor('gemini-3.8-flash', '2026-12-31')).toEqual(before);
    expect(priceFor('gemini-3.8-flash', '2026-12-31T23:59:59.999Z')).toEqual(before);
    expect(priceFor('gemini-3.8-flash', '2027-01-01')).toEqual(after);
    expect(priceFor('gemini-3.8-flash', new Date('2027-06-01T00:00:00Z'))).toEqual(after);
  });

  it('is undefined for an unknown model', () => {
    expect(priceFor('my-custom-model', '2026-12-19')).toBeUndefined();
  });
});

describe('costForModel', () => {
  const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 };
  it('prices with the rates of that model', () => {
    expect(costForModel(usage, 'gemini-4-carbon', '2026-12-19')).toBeCloseTo(24);
    expect(costForModel(usage, 'gemini-3.5-flash-lite', '2026-12-19')).toBeCloseTo(2.8);
  });
  it('is undefined for an unknown model, never the Hydrogen price', () => {
    expect(costForModel(usage, 'nope', '2026-12-19')).toBeUndefined();
  });
  it('keeps costUsd with the default rates', () => {
    expect(costUsd(usage)).toBeCloseTo(9);
  });
});

describe('ProjectConfig models', () => {
  it('parses a project.json written before per-task models existed', () => {
    const legacy = ProjectConfig.parse({ model: 'gemini-4-hydrogen', chunkSize: 5, batchSize: 25 });
    expect(legacy.models).toBeUndefined();
    expect(taskModel(legacy, 'extraction')).toEqual({
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'medium',
    });
    expect(taskModel(legacy, 'translation')).toEqual({
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'low',
    });
  });

  it('uses the default model when project.json is empty', () => {
    expect(taskModel(ProjectConfig.parse({}), 'translation').model).toBe('gemini-4-hydrogen');
  });

  it('adds the recommended level only for a model of the catalog', () => {
    const noLow = ProjectConfig.parse({ model: 'gemini-3.5-flash-lite' });
    expect(taskModel(noLow, 'translation')).toEqual({
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: 'low',
    });
    expect(taskModel(ProjectConfig.parse({ model: 'custom-x' }), 'extraction')).toEqual({
      model: 'custom-x',
    });
  });

  it('lets an explicit per-task model win over the legacy field', () => {
    const config = ProjectConfig.parse({
      model: 'gemini-4-hydrogen',
      models: {
        extraction: {
          model: 'gemini-helium',
          fallback: 'gemini-4-hydrogen',
          thinkingLevel: 'high',
        },
      },
    });
    expect(taskModel(config, 'extraction')).toEqual({
      model: 'gemini-helium',
      fallback: 'gemini-4-hydrogen',
      thinkingLevel: 'high',
    });
    expect(taskModel(config, 'translation').model).toBe('gemini-4-hydrogen');
  });

  it('rejects an invalid thinking level or an empty model', () => {
    expect(() =>
      ProjectConfig.parse({ models: { extraction: { model: 'm', thinkingLevel: 'max' } } }),
    ).toThrow();
    expect(() => ProjectConfig.parse({ models: { translation: { model: '' } } })).toThrow();
  });
});

describe('supportsThinkingLevel', () => {
  it('is false for Hydrogen minimal, true for Helium minimal and for unknown models', () => {
    expect(supportsThinkingLevel('gemini-4-hydrogen', 'minimal')).toBe(false);
    expect(supportsThinkingLevel('gemini-helium', 'minimal')).toBe(true);
    expect(supportsThinkingLevel('custom-x', 'minimal')).toBe(true);
  });
});
