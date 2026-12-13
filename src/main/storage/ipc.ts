import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { z } from 'zod';
import { BatchSnapshot, EntityRegistry, ProjectConfig, ReviewState } from '@core/index';
import { addNovel, findNovel, listNovels, removeNovel, touchNovel } from './novels';
import {
  initProject,
  listBatches,
  listChapters,
  listRuns,
  readBatch,
  readChapter,
  readEntities,
  readProjectConfig,
  readReviewState,
  readStyleGuide,
  writeBatch,
  writeEntities,
  writeProjectConfig,
  writeReviewState,
  writeStyleGuide,
} from './project';

const appData = (): string => app.getPath('userData');

/** The renderer may only address folders the user opened: novelDir must be a remembered novel. */
async function knownNovel(input: unknown): Promise<string> {
  const novelDir = z.string().min(1).parse(input);
  const known = await findNovel(appData(), novelDir);
  if (known === null) throw new Error(`Unknown novel folder: ${novelDir}`);
  return known;
}

/** Registers a handler whose first argument is a remembered novel folder and the rest is validated by `schema`. */
function handleNovel<S extends z.ZodType>(
  channel: string,
  schema: S,
  fn: (novelDir: string, payload: z.output<S>) => Promise<unknown>,
): void {
  ipcMain.handle(channel, async (_event, novelDir: unknown, payload: unknown) =>
    fn(await knownNovel(novelDir), schema.parse(payload)),
  );
}

const none = z.undefined();

export function registerStorageIpc(): void {
  ipcMain.handle('novels:list', () => listNovels(appData()));
  ipcMain.handle('novels:openFolder', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = { properties: ['openDirectory' as const] };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    const folder = result.filePaths[0];
    if (result.canceled || !folder) return null;
    return addNovel(appData(), folder);
  });
  ipcMain.handle('novels:remove', async (_event, novelDir: unknown) =>
    removeNovel(appData(), z.string().min(1).parse(novelDir)),
  );

  handleNovel('project:open', none, async (novelDir) => {
    await initProject(novelDir);
    await touchNovel(appData(), novelDir);
    return readProjectConfig(novelDir);
  });
  handleNovel('project:getConfig', none, (d) => readProjectConfig(d));
  handleNovel('project:setConfig', ProjectConfig, (d, config) => writeProjectConfig(d, config));
  handleNovel('project:getStyleGuide', none, (d) => readStyleGuide(d));
  handleNovel('project:setStyleGuide', z.string(), (d, text) => writeStyleGuide(d, text));
  handleNovel('project:getEntities', none, (d) => readEntities(d));
  handleNovel('project:setEntities', EntityRegistry, (d, registry) => writeEntities(d, registry));
  handleNovel('project:listBatches', none, (d) => listBatches(d));
  handleNovel('project:getBatch', z.number().int().positive(), (d, id) => readBatch(d, id));
  handleNovel('project:setBatch', BatchSnapshot, (d, snapshot) => writeBatch(d, snapshot));
  handleNovel('project:getReviewState', none, (d) => readReviewState(d));
  handleNovel('project:setReviewState', ReviewState, (d, state) => writeReviewState(d, state));
  handleNovel('project:listRuns', none, (d) => listRuns(d));
  handleNovel('project:listChapters', none, (d) => listChapters(d));
  handleNovel('project:readChapter', z.number().int().nonnegative(), (d, n) => readChapter(d, n));
}
