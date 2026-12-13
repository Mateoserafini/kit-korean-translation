import { describe, expect, it } from 'vitest';
import { nameForBatch } from './names';

const entity = {
  nameEs: 'Shirone',
  nameOverrides: [
    { fromBatch: 10, nameEs: 'Shirone Arrow' },
    { fromBatch: 3, nameEs: 'Shirone A.' },
  ],
};

describe('nameForBatch', () => {
  it('uses the base name before any override', () => {
    expect(nameForBatch(entity, 1)).toBe('Shirone');
    expect(nameForBatch(entity, 2)).toBe('Shirone');
  });
  it('applies the override from its batch onwards', () => {
    expect(nameForBatch(entity, 3)).toBe('Shirone A.');
    expect(nameForBatch(entity, 9)).toBe('Shirone A.');
  });
  it('the latest fromBatch <= batchId wins regardless of array order', () => {
    expect(nameForBatch(entity, 10)).toBe('Shirone Arrow');
    expect(nameForBatch(entity, 52)).toBe('Shirone Arrow');
  });
  it('works without overrides', () => {
    expect(nameForBatch({ nameEs: 'Blink', nameOverrides: [] }, 5)).toBe('Blink');
  });
});
