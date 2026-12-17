import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';
import { registerEngineIpc } from './engine/ipc';
import { registerExportIpc } from './export/ipc';
import { registerStorageIpc } from './storage/ipc';
import { registerTranslationIpc } from './translation/ipc';

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0b0d12',
    title: 'Kit Korean Translation',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

void app.whenReady().then(() => {
  registerStorageIpc();
  registerTranslationIpc(registerEngineIpc());
  registerExportIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
