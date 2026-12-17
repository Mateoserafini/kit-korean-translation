import { describe, expect, it } from 'vitest';
import {
  BatchSnapshot,
  Candidate,
  Entity,
  EntityRegistry,
  ExtractionResult,
  ProjectConfig,
  BatchSummaryResult,
  ReviewState,
  RunLog,
  TranslationResult,
  translationResponseSchema,
  batchSummaryResponseSchema,
  extractionResponseSchema,
} from './schemas';

const quote = { chapter: 3, text: '시로네는 검을 들었다.' };

const entity = {
  id: 'e1',
  type: 'character',
  hangul: '시로네',
  nameEs: 'Shirone',
  firstSeenChapter: 1,
  status: 'pending',
};

const candidate = {
  id: 'c1',
  hangul: '아르핀',
  nameEs: 'Arpin',
  type: 'character',
  role: 'Amiga',
  description: 'Compañera de clase',
  quotes: [quote],
  classification: 'new',
};

describe('ProjectConfig', () => {
  it('applies defaults', () => {
    expect(ProjectConfig.parse({})).toEqual({
      model: 'gemini-4-hydrogen',
      chunkSize: 5,
      batchSize: 25,
    });
  });
  it('keeps translation optional and fills its defaults when present', () => {
    expect(ProjectConfig.parse({}).translation).toBeUndefined();
    expect(ProjectConfig.parse({ translation: {} }).translation).toEqual({
      outputDir: 'TRANSLATED_ES',
    });
    expect(
      ProjectConfig.parse({
        translation: { spanishTitle: 'Shirone', outputDir: 'ES', englishDir: 'D:/en' },
      }).translation,
    ).toEqual({ spanishTitle: 'Shirone', outputDir: 'ES', englishDir: 'D:/en' });
  });
  it('only accepts a plain folder name as translation output', () => {
    for (const outputDir of [
      '',
      '..',
      '.',
      '../x',
      'a/b',
      'a\\b',
      'C:\\x',
      '/abs',
      '.nexus',
      '...',
      'CON',
      'nul.txt',
      'LPT1',
      'x.',
      'x ',
      'a\u0000b',
    ]) {
      expect(ProjectConfig.safeParse({ translation: { outputDir } }).success).toBe(false);
    }
    expect(ProjectConfig.safeParse({ translation: { spanishTitle: '' } }).success).toBe(false);
  });
  it('rejects non-positive sizes', () => {
    expect(ProjectConfig.safeParse({ chunkSize: 0 }).success).toBe(false);
    expect(ProjectConfig.safeParse({ batchSize: 2.5 }).success).toBe(false);
  });
});

describe('Entity', () => {
  it('accepts a minimal entity and fills array defaults', () => {
    const e = Entity.parse(entity);
    expect(e.hangulVariants).toEqual([]);
    expect(e.nameOverrides).toEqual([]);
    expect(e.chaptersSeen).toEqual([]);
  });
  it('rejects an invalid status', () => {
    expect(Entity.safeParse({ ...entity, status: 'frozen' }).success).toBe(false);
  });
  it('rejects an invalid type and translationType', () => {
    expect(Entity.safeParse({ ...entity, type: 'monster' }).success).toBe(false);
    expect(Entity.safeParse({ ...entity, translationType: 'french' }).success).toBe(false);
  });
  it('accepts overrides and optional fields', () => {
    const e = Entity.parse({
      ...entity,
      fullNameEs: 'Shirone Arrow',
      translationType: 'english',
      nameOverrides: [{ fromBatch: 3, nameEs: 'Shirone Arrow' }],
    });
    expect(e.nameOverrides).toHaveLength(1);
  });
});

describe('EntityRegistry', () => {
  it('requires version 1', () => {
    expect(EntityRegistry.safeParse({ version: 1, entities: [entity] }).success).toBe(true);
    expect(EntityRegistry.safeParse({ version: 2, entities: [] }).success).toBe(false);
    expect(EntityRegistry.safeParse({ entities: [] }).success).toBe(false);
  });
});

describe('BatchSnapshot', () => {
  const batch = {
    batchId: 1,
    fromChapter: 1,
    toChapter: 25,
    status: 'open',
    summary: '',
    entries: [{ entityId: 'e1', role: 'Protagonista', description: 'Huérfano', state: 'vivo' }],
    newEntityIds: ['e1'],
  };
  it('accepts a valid snapshot', () => {
    expect(BatchSnapshot.safeParse(batch).success).toBe(true);
  });
  it('rejects an invalid status', () => {
    expect(BatchSnapshot.safeParse({ ...batch, status: 'frozen' }).success).toBe(false);
  });
});

describe('Candidate / ReviewState', () => {
  it('accepts a candidate and rejects a bad classification', () => {
    expect(Candidate.safeParse(candidate).success).toBe(true);
    expect(Candidate.safeParse({ ...candidate, classification: 'dup' }).success).toBe(false);
  });
  it('accepts optional hangulVariants on a candidate and rejects non-strings', () => {
    expect(Candidate.parse({ ...candidate, hangulVariants: ['a b'] }).hangulVariants).toEqual([
      'a b',
    ]);
    expect(Candidate.parse(candidate).hangulVariants).toBeUndefined();
    expect(Candidate.safeParse({ ...candidate, hangulVariants: [1] }).success).toBe(false);
  });
  it('accepts review state with and without pre-extraction', () => {
    const base = { batchId: 1, chunkId: 2, candidates: [candidate] };
    expect(ReviewState.safeParse({ ...base, preExtracted: null }).success).toBe(true);
    expect(
      ReviewState.safeParse({
        ...base,
        preExtracted: { batchId: 1, chunkId: 3, candidates: [candidate] },
      }).success,
    ).toBe(true);
    expect(ReviewState.safeParse({ ...base, preExtracted: { batchId: 1 } }).success).toBe(false);
  });
});

describe('ReviewState loop fields', () => {
  const old = { batchId: 1, chunkId: 2, candidates: [], preExtracted: null };
  it('still parses a file written before the loop fields existed, unchanged', () => {
    expect(ReviewState.parse(old)).toEqual(old);
  });
  it('accepts every phase and an error message', () => {
    for (const phase of ['idle', 'extracting', 'reviewing', 'awaiting-close', 'done', 'error']) {
      expect(
        ReviewState.safeParse({ ...old, phase, error: 'boom', reviewedCount: 3 }).success,
      ).toBe(true);
    }
  });
  it('rejects an unknown phase and a negative count', () => {
    expect(ReviewState.safeParse({ ...old, phase: 'paused' }).success).toBe(false);
    expect(ReviewState.safeParse({ ...old, reviewedCount: -1 }).success).toBe(false);
  });
});

describe('BatchSummaryResult', () => {
  it('requires a summary and agrees with the response schema', () => {
    expect(BatchSummaryResult.safeParse({ summary: 'Resumen.' }).success).toBe(true);
    expect(BatchSummaryResult.safeParse({}).success).toBe(false);
    expect(batchSummaryResponseSchema.required).toEqual(['summary']);
  });
});

describe('RunLog', () => {
  const run = {
    id: 1,
    chunk: { batchId: 1, chunkId: 1, fromChapter: 1, toChapter: 5 },
    model: 'gemini-4-hydrogen',
    inputTokens: 1000,
    outputTokens: 200,
    costUsd: 0.003,
    finishReason: 'STOP',
    startedAt: '2026-12-13T10:00:00.000Z',
    durationMs: 1500,
  };
  it('accepts a run with and without error', () => {
    expect(RunLog.safeParse(run).success).toBe(true);
    expect(
      RunLog.safeParse({ ...run, finishReason: 'MAX_TOKENS', error: 'truncated' }).success,
    ).toBe(true);
  });
  it('rejects negative tokens', () => {
    expect(RunLog.safeParse({ ...run, inputTokens: -1 }).success).toBe(false);
  });
  it('accepts an optional kind and rejects an unknown one', () => {
    expect(RunLog.parse(run).kind).toBeUndefined();
    for (const kind of ['extraction', 'summary', 'translation']) {
      expect(RunLog.parse({ ...run, kind }).kind).toBe(kind);
    }
    expect(RunLog.safeParse({ ...run, kind: 'other' }).success).toBe(false);
  });
});

/** Minimal validator for the OpenAPI subset used by extractionResponseSchema. */
function conforms(schema: Record<string, unknown>, value: unknown): boolean {
  const type = schema.type;
  if (type === 'string') {
    if (typeof value !== 'string') return false;
    const en = schema.enum as string[] | undefined;
    return !en || en.includes(value);
  }
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'array') {
    return (
      Array.isArray(value) &&
      value.every((v) => conforms(schema.items as Record<string, unknown>, v))
    );
  }
  if (type === 'object') {
    if (typeof value !== 'object' || value === null) return false;
    const props = schema.properties as Record<string, Record<string, unknown>>;
    const required = (schema.required ?? []) as string[];
    const obj = value as Record<string, unknown>;
    if (required.some((k) => !(k in obj))) return false;
    return Object.entries(obj).every(([k, v]) => k in props && conforms(props[k]!, v));
  }
  return false;
}

describe('ExtractionResult', () => {
  const sample = {
    newEntities: [
      {
        hangul: '시로네',
        nameEs: 'Shirone',
        type: 'character',
        fullNameEs: 'Shirone Arrow',
        role: 'Protagonista',
        description: 'Un chico curioso',
        quotes: [quote],
      },
      {
        hangul: '블링크',
        nameEs: 'Blink',
        type: 'skill',
        translationType: 'english',
        role: 'Habilidad',
        description: 'Teletransporte corto',
        quotes: [quote],
      },
    ],
    newVariants: [{ hangul: '시로네', variant: '시로', quote }],
    updatedRoles: [
      { hangul: '시로네', role: 'Mago', description: 'Ahora es mago', quotes: [quote] },
    ],
  };

  it('parses a valid sample and agrees with the response schema', () => {
    expect(ExtractionResult.safeParse(sample).success).toBe(true);
    expect(conforms(extractionResponseSchema, sample)).toBe(true);
  });
  it('both reject a missing quote and a bad type', () => {
    const bad = {
      ...sample,
      newEntities: [{ ...sample.newEntities[0]!, type: 'monster' }],
    };
    expect(ExtractionResult.safeParse(bad).success).toBe(false);
    expect(conforms(extractionResponseSchema, bad)).toBe(false);

    const noQuote = { ...sample, newVariants: [{ hangul: '시로네', variant: '시로' }] };
    expect(ExtractionResult.safeParse(noQuote).success).toBe(false);
    expect(conforms(extractionResponseSchema, noQuote)).toBe(false);
  });
  it('keeps optional hangulVariants of a new entity and agrees with the response schema', () => {
    const withVariants = {
      ...sample,
      newEntities: [{ ...sample.newEntities[0]!, hangulVariants: ['오젠트 리안'] }],
    };
    expect(ExtractionResult.parse(withVariants).newEntities[0]!.hangulVariants).toEqual([
      '오젠트 리안',
    ]);
    expect(conforms(extractionResponseSchema, withVariants)).toBe(true);
    expect(ExtractionResult.parse(sample).newEntities[0]!.hangulVariants).toBeUndefined();
    const bad = {
      ...sample,
      newEntities: [{ ...sample.newEntities[0]!, hangulVariants: [1] }],
    };
    expect(ExtractionResult.safeParse(bad).success).toBe(false);
    expect(conforms(extractionResponseSchema, bad)).toBe(false);
    const props = extractionResponseSchema.properties.newEntities.items;
    expect(props.required).not.toContain('hangulVariants');
  });
  it('response schema has no unsupported keywords', () => {
    const text = JSON.stringify(extractionResponseSchema);
    expect(text).not.toContain('$ref');
    expect(text).not.toContain('additionalProperties');
  });
});

describe('TranslationResult', () => {
  const sample = { arcTitleEs: 'Avance forzoso', body: 'Párrafo uno.\n\nPárrafo dos.' };
  it('parses a valid sample and agrees with the response schema', () => {
    expect(TranslationResult.safeParse(sample).success).toBe(true);
    expect(conforms(translationResponseSchema, sample)).toBe(true);
    expect(translationResponseSchema.required).toEqual(['arcTitleEs', 'body']);
  });
  it('both reject empty or missing fields', () => {
    for (const bad of [{ ...sample, body: '' }, { ...sample, arcTitleEs: '' }, { body: 'x' }]) {
      expect(TranslationResult.safeParse(bad).success).toBe(false);
    }
    expect(conforms(translationResponseSchema, { body: 'x' })).toBe(false);
    expect(conforms(translationResponseSchema, { ...sample, body: 3 })).toBe(false);
  });
});
