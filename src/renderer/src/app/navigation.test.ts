import { describe, expect, it } from 'vitest';
import { SCREEN_IDS, initialScreen, isScreenDisabled, resolveScreen } from './navigation';

describe('navigation', () => {
  it('keeps the sidebar order of the spec', () => {
    expect([...SCREEN_IDS]).toEqual([
      'novels',
      'bucle',
      'batches',
      'translate',
      'entities',
      'style-guide',
      'export',
      'settings',
    ]);
  });

  it('disables novel-bound screens without a novel', () => {
    const disabled = SCREEN_IDS.filter((s) => isScreenDisabled(s, false));
    expect(disabled).toEqual([
      'bucle',
      'batches',
      'translate',
      'entities',
      'style-guide',
      'export',
    ]);
    expect(SCREEN_IDS.filter((s) => isScreenDisabled(s, true))).toEqual([]);
  });

  it('falls back to Novelas only when the screen is disabled', () => {
    expect(resolveScreen('entities', false)).toBe('novels');
    expect(resolveScreen('settings', false)).toBe('settings');
    expect(resolveScreen('entities', true)).toBe('entities');
  });

  it('opens on Novelas without a novel and on Bucle with one', () => {
    expect(initialScreen(false)).toBe('novels');
    expect(initialScreen(true)).toBe('bucle');
  });
});
