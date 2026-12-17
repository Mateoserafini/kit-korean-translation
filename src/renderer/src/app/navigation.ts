export const SCREEN_IDS = [
  'novels',
  'bucle',
  'batches',
  'translate',
  'entities',
  'style-guide',
  'export',
  'settings',
] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

/** Screens usable without a selected novel. */
const NOVEL_FREE: readonly ScreenId[] = ['novels', 'settings'];

export function isScreenDisabled(screen: ScreenId, hasNovel: boolean): boolean {
  return !hasNovel && !NOVEL_FREE.includes(screen);
}

/** Falls back to Novelas when the requested screen needs a novel and none is selected. */
export function resolveScreen(requested: ScreenId, hasNovel: boolean): ScreenId {
  return isScreenDisabled(requested, hasNovel) ? 'novels' : requested;
}

/** First screen shown at startup: the loop when a novel is remembered, otherwise Novelas. */
export function initialScreen(hasNovel: boolean): ScreenId {
  return hasNovel ? 'bucle' : 'novels';
}
