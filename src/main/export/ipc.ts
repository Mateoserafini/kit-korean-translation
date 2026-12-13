import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BrowserWindow, dialog, ipcMain } from 'electron';
import { knownNovel } from '../engine/ipc';
import { ExportFormat, ExportScopeInput, previewGlossary, renderExport } from './export';

/** Export IPC: `export:preview` returns the Glossary; `export:save` asks where to save and returns the path (null on cancel). */
export function registerExportIpc(): void {
  ipcMain.handle('export:preview', async (_event, novelDir: unknown, scope: unknown) =>
    previewGlossary(await knownNovel(novelDir), ExportScopeInput.parse(scope)),
  );

  ipcMain.handle(
    'export:save',
    async (event, novelDir: unknown, scope: unknown, format: unknown) => {
      const dir = await knownNovel(novelDir);
      const { fileName, content } = await renderExport(
        dir,
        ExportScopeInput.parse(scope),
        ExportFormat.parse(format),
      );
      const kind = format === 'json' ? 'JSON' : 'Markdown';
      const options = {
        title: 'Guardar glosario',
        defaultPath: join(dir, fileName),
        filters: [{ name: kind, extensions: [format === 'json' ? 'json' : 'md'] }],
      };
      const window = BrowserWindow.fromWebContents(event.sender);
      const result = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return null;
      await writeFile(result.filePath, content, 'utf8');
      return result.filePath;
    },
  );
}
