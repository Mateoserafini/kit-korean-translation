import type { Entity, EntityRegistry } from '../schemas';

export function entity(p: Partial<Entity> & Pick<Entity, 'id' | 'hangul' | 'nameEs'>): Entity {
  return {
    type: 'character',
    hangulVariants: [],
    nameOverrides: [],
    firstSeenChapter: 1,
    chaptersSeen: [1],
    status: 'approved',
    ...p,
  };
}

export const registry: EntityRegistry = {
  version: 1,
  entities: [
    entity({ id: 'ent-1', hangul: '시로네', nameEs: 'Shirone', hangulVariants: ['시론'] }),
    entity({ id: 'ent-2', hangul: '리안', nameEs: 'Rian' }),
    entity({
      id: 'ent-3',
      hangul: '윈드 커터',
      nameEs: 'Wind Cutter',
      type: 'skill',
      status: 'locked',
      chaptersSeen: [],
    }),
  ],
};
