import { describe, expect, it } from 'vitest';
import type { BatchSnapshot, Entity, EntityRegistry } from '../schemas';
import { buildGlossary, exportFileName, toJson, toMarkdown } from './index';

function ent(p: Partial<Entity> & { id: string }): Entity {
  return {
    type: 'character',
    hangul: '시로네',
    hangulVariants: [],
    nameEs: 'Shirone',
    nameOverrides: [],
    firstSeenChapter: 1,
    chaptersSeen: [1],
    status: 'approved',
    ...p,
  };
}
const registry: EntityRegistry = {
  version: 1,
  entities: [
    ent({
      id: 'shirone',
      fullNameEs: 'Shirone Arian',
      nameOverrides: [{ fromBatch: 2, nameEs: 'Shirone el Mago' }],
    }),
    ent({
      id: 'blink',
      type: 'skill',
      hangul: '블링크',
      nameEs: 'Blink',
      translationType: 'english',
      firstSeenChapter: 10,
    }),
    ent({
      id: 'late',
      type: 'place',
      hangul: '엘프숲',
      nameEs: 'Bosque Elfo',
      firstSeenChapter: 30,
    }),
  ],
};
const mk = (batchId: number, entries: Array<[string, string]>, summary: string): BatchSnapshot => ({
  batchId,
  fromChapter: (batchId - 1) * 25 + 1,
  toChapter: batchId * 25,
  status: 'closed',
  summary,
  entries: entries.map(([entityId, role]) => ({
    entityId,
    role,
    description: `desc ${role}`,
    state: '',
  })),
  newEntityIds: [],
});
const batches = [
  mk(
    1,
    [
      ['shirone', 'Aprendiz'],
      ['blink', 'Hechizo básico'],
    ],
    'Resumen uno.',
  ),
  mk(
    2,
    [
      ['shirone', 'Mago'],
      ['late', 'Bosque secreto'],
      ['ghost', 'x'],
    ],
    'Resumen dos.',
  ),
];

describe('buildGlossary', () => {
  it('batch scope excludes entities first seen later and uses that batch snapshot', () => {
    const g = buildGlossary(registry, batches, { kind: 'batch', batchId: 1 });
    expect(g.entries.map((e) => e.hangul)).toEqual(['시로네', '블링크']);
    expect(g.entries[0]).toMatchObject({
      nameEs: 'Shirone',
      role: 'Aprendiz',
      fullNameEs: 'Shirone Arian',
    });
    expect(g.summary).toBe('Resumen uno.');
    expect(g.toChapter).toBe(25);
    expect(g.warnings).toEqual([]);
  });
  it('does not leak future roles and warns about unknown ids only within visible batches', () => {
    const g1 = buildGlossary(registry, batches, { kind: 'batch', batchId: 1 });
    expect(JSON.stringify(g1)).not.toContain('Mago');
    const g2 = buildGlossary(registry, batches, { kind: 'batch', batchId: 2 });
    expect(g2.entries.find((e) => e.hangul === '시로네')!.role).toBe('Mago');
    expect(g2.warnings).toEqual(['Lote 2: la entidad "ghost" no existe en el registro.']);
  });
  it('falls back to the latest earlier snapshot that contains the entity', () => {
    const g = buildGlossary(registry, batches, { kind: 'batch', batchId: 2 });
    expect(g.entries.find((e) => e.hangul === '블링크')!.role).toBe('Hechizo básico');
  });
  it('untilChapter uses the containing batch (name override and role)', () => {
    const g = buildGlossary(registry, batches, { kind: 'untilChapter', chapter: 35 });
    expect(g.batchId).toBe(2);
    expect(g.entries[0]).toMatchObject({ nameEs: 'Shirone el Mago', role: 'Mago' });
    expect(g.summary).toBeUndefined();
    const early = buildGlossary(registry, batches, { kind: 'untilChapter', chapter: 20 });
    expect(early.entries.map((e) => e.hangul)).toEqual(['시로네', '블링크']);
    expect(early.entries[0]!.nameEs).toBe('Shirone');
  });
  it('untilChapter beyond all batches uses the last batch starting before it; before all uses base data', () => {
    expect(buildGlossary(registry, batches, { kind: 'untilChapter', chapter: 500 }).batchId).toBe(
      2,
    );
    const none = buildGlossary(registry, batches, { kind: 'untilChapter', chapter: 0 });
    expect(none.batchId).toBeUndefined();
    expect(none.entries).toEqual([]);
  });
  it('throws on an unknown batch', () => {
    expect(() => buildGlossary(registry, batches, { kind: 'batch', batchId: 9 })).toThrow(
      'Unknown batch: 9',
    );
  });
});

describe('formats', () => {
  const g = buildGlossary(registry, batches, { kind: 'batch', batchId: 1 });
  it('toJson is pretty with a stable key order', () => {
    const json = toJson(g);
    expect(json).toBe(toJson(JSON.parse(JSON.stringify(g))));
    expect(Object.keys(JSON.parse(json))).toEqual([
      'scope',
      'batchId',
      'toChapter',
      'summary',
      'entities',
    ]);
    expect(Object.keys(JSON.parse(json).entities[0])).toEqual([
      'type',
      'hangul',
      'hangulVariants',
      'nameEs',
      'fullNameEs',
      'role',
      'description',
      'firstSeenChapter',
    ]);
    expect(json).toContain('\n  "scope"');
  });
  it('toMarkdown matches the snapshot', () => {
    expect(toMarkdown(g, { title: 'Mi novela' })).toBe(
      [
        '# Mi novela',
        '',
        'Glosario del lote 1 (hasta el capítulo 25).',
        '',
        '## Resumen del lote',
        '',
        'Resumen uno.',
        '',
        '## Personajes',
        '',
        '| Hangul | Español | Nombre completo | Rol |',
        '|---|---|---|---|',
        '| 시로네 | Shirone | Shirone Arian | Aprendiz |',
        '',
        '## Habilidades',
        '',
        '| Hangul | Español | Nombre completo | Rol |',
        '|---|---|---|---|',
        '| 블링크 | Blink |  | Hechizo básico |',
        '',
      ].join('\n'),
    );
  });
  it('escapes pipes and newlines in cells', () => {
    const md = toMarkdown(
      { ...g, entries: [{ ...g.entries[0]!, role: 'a|b\nc' }] },
      { title: 't' },
    );
    expect(md).toContain('| a\\|b c |');
  });
});

describe('exportFileName', () => {
  it('builds Windows-safe names', () => {
    expect(exportFileName('', { kind: 'batch', batchId: 3 }, 'json')).toBe('glosario-lote-03.json');
    expect(exportFileName('', { kind: 'untilChapter', chapter: 250 }, 'md')).toBe(
      'glosario-hasta-cap-0250.md',
    );
    expect(
      exportFileName('El Mago: ¿Reencarnado? <1>/\\', { kind: 'batch', batchId: 12 }, 'md'),
    ).toBe('el-mago-reencarnado-1-glosario-lote-12.md');
    expect(exportFileName('!!!', { kind: 'batch', batchId: 1 }, 'json')).toBe(
      'glosario-lote-01.json',
    );
  });
});
