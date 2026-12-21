import { join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { registerEngineIpc } from './engine/ipc';
import { registerExportIpc } from './export/ipc';
import { createLogger, instrumentIpc } from './logger';
import { registerStorageIpc } from './storage/ipc';
import { registerTranslationIpc } from './translation/ipc';

const logger = createLogger(join(app.getPath('userData'), 'logs'));
process.on('uncaughtException', (error) => logger.error('uncaughtException', error));
process.on('unhandledRejection', (reason) => logger.error('unhandledRejection', reason));
logger.info(`startup v${app.getVersion()} electron ${process.versions.electron}`);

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

  window.on('unresponsive', () => logger.error('window unresponsive'));
  window.webContents.on('render-process-gone', (_event, details) =>
    logger.error(`render-process-gone: ${details.reason} (exit ${details.exitCode})`),
  );

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

void app.whenReady().then(() => {
  instrumentIpc(ipcMain, logger);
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
