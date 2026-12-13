import { contextBridge } from 'electron';

// Typed IPC bridge. Domain channels are added from module F1 onward.
const api = {
  platform: process.platform,
};

export type PreloadApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
