/** Derived from the bridge so the renderer needs no import from the preload project. */
export type NovelEntry = Awaited<ReturnType<Window['api']['novels']['list']>>[number];
