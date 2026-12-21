import { contextBridge, ipcRenderer } from 'electron';
import type { KitApi, ReviewUpdate, TranslationUpdate } from './api';

export type {
  KitApi,
  NovelEntry,
  ReviewStatus,
  ReviewUpdate,
  TranslationStatus,
  TranslationUpdate,
} from './api';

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
    listBatches: (novelDir) => call('project:listBatches', novelDir),
    getBatch: (novelDir, batchId) => call('project:getBatch', novelDir, batchId),
    getReviewState: (novelDir) => call('project:getReviewState', novelDir),
    listRuns: (novelDir) => call('project:listRuns', novelDir),
    listChapters: (novelDir) => call('project:listChapters', novelDir),
    readChapter: (novelDir, chapter) => call('project:readChapter', novelDir, chapter),
    reset: (novelDir) => call('project:reset', novelDir),
  },
  gemini: {
    hasKey: () => call('gemini:hasKey'),
    saveKey: (key) => call('gemini:saveKey', key),
    clearKey: () => call('gemini:clearKey'),
    listModels: () => call('gemini:listModels'),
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
  entities: {
    rename: (novelDir, id, nameEs) => call('entities:rename', novelDir, { id, nameEs }),
    setOverride: (novelDir, id, fromBatch, nameEs) =>
      call('entities:setOverride', novelDir, { id, fromBatch, nameEs }),
    removeOverride: (novelDir, id, fromBatch) =>
      call('entities:removeOverride', novelDir, { id, fromBatch }),
    setStatus: (novelDir, id, status) => call('entities:setStatus', novelDir, { id, status }),
    merge: (novelDir, keepId, dropId) => call('entities:merge', novelDir, { keepId, dropId }),
  },
  translation: {
    status: (novelDir) => call('translation:status', novelDir),
    start: (novelDir, chapters) => call('translation:start', novelDir, { chapters }),
    pause: (novelDir) => call('translation:pause', novelDir),
    resume: (novelDir) => call('translation:resume', novelDir),
    cancel: (novelDir) => call('translation:cancel', novelDir),
    read: (novelDir, chapter) => call('translation:read', novelDir, { chapter }),
    setConfig: (novelDir, config) => call('translation:setConfig', novelDir, config),
    onUpdated: (callback) => {
      const listener = (_event: unknown, update: TranslationUpdate) => callback(update);
      ipcRenderer.on('translation:updated', listener);
      return () => {
        ipcRenderer.removeListener('translation:updated', listener);
      };
    },
  },
  export: {
    preview: (novelDir, scope) => call('export:preview', novelDir, scope),
    save: (novelDir, scope, format) => call('export:save', novelDir, scope, format),
  },
};

contextBridge.exposeInMainWorld('api', api);
