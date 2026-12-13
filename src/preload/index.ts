import { contextBridge, ipcRenderer } from 'electron';
import type { KitApi, ReviewUpdate } from './api';

export type { KitApi, NovelEntry, ReviewStatus, ReviewUpdate } from './api';

const call = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: KitApi = {
  platform: process.platform,
  novels: {
    list: () => call('novels:list'),
    openFolder: () => call('novels:openFolder'),
    remove: (novelDir) => call('novels:remove', novelDir),
  },
  project: {
    open: (novelDir) => call('project:open', novelDir),
    getConfig: (novelDir) => call('project:getConfig', novelDir),
    setConfig: (novelDir, config) => call('project:setConfig', novelDir, config),
    getStyleGuide: (novelDir) => call('project:getStyleGuide', novelDir),
    setStyleGuide: (novelDir, text) => call('project:setStyleGuide', novelDir, text),
    getEntities: (novelDir) => call('project:getEntities', novelDir),
    setEntities: (novelDir, registry) => call('project:setEntities', novelDir, registry),
    listBatches: (novelDir) => call('project:listBatches', novelDir),
    getBatch: (novelDir, batchId) => call('project:getBatch', novelDir, batchId),
    setBatch: (novelDir, snapshot) => call('project:setBatch', novelDir, snapshot),
    getReviewState: (novelDir) => call('project:getReviewState', novelDir),
    setReviewState: (novelDir, state) => call('project:setReviewState', novelDir, state),
    listRuns: (novelDir) => call('project:listRuns', novelDir),
    listChapters: (novelDir) => call('project:listChapters', novelDir),
    readChapter: (novelDir, chapter) => call('project:readChapter', novelDir, chapter),
  },
  gemini: {
    hasKey: () => call('gemini:hasKey'),
    saveKey: (key) => call('gemini:saveKey', key),
    clearKey: () => call('gemini:clearKey'),
  },
  review: {
    status: (novelDir) => call('review:status', novelDir),
    start: (novelDir) => call('review:start', novelDir),
    pause: (novelDir) => call('review:pause', novelDir),
    approve: (novelDir, candidateId, edits) =>
      call('review:approve', novelDir, { candidateId, edits }),
    merge: (novelDir, candidateId, intoEntityId) =>
      call('review:merge', novelDir, { candidateId, intoEntityId }),
    discard: (novelDir, candidateId) => call('review:discard', novelDir, { candidateId }),
    next: (novelDir) => call('review:next', novelDir),
    retry: (novelDir) => call('review:retry', novelDir),
    summaryDraft: (novelDir) => call('review:summaryDraft', novelDir),
    closeBatch: (novelDir, input) => call('review:closeBatch', novelDir, input),
    onUpdated: (callback) => {
      const listener = (_event: unknown, update: ReviewUpdate) => callback(update);
      ipcRenderer.on('review:updated', listener);
      return () => {
        ipcRenderer.removeListener('review:updated', listener);
      };
    },
  },
};

contextBridge.exposeInMainWorld('api', api);
