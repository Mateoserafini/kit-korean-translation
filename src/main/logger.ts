import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const LOG_FILE = 'main.log';
export const MAX_LOG_BYTES = 1024 * 1024;
export const SLOW_IPC_MS = 5000;
const MAX_MESSAGE = 500;

export interface Logger {
  info(message: string): void;
  error(message: string, error?: unknown): void;
}

/** Small rotating file log (`<dir>/main.log`, one old copy `main.log.1`). Never throws: logging must not break the app. */
export function createLogger(
  dir: string,
  maxBytes = MAX_LOG_BYTES,
  now = () => new Date(),
): Logger {
  const file = join(dir, LOG_FILE);
  function write(level: string, message: string): void {
    try {
      mkdirSync(dir, { recursive: true });
      const line = `${now().toISOString()} ${level} ${message}\n`;
      let size = 0;
      try {
        size = statSync(file).size;
      } catch {
        // no log yet
      }
      if (size + line.length > maxBytes) renameSync(file, `${file}.1`);
      appendFileSync(file, line, 'utf8');
    } catch {
      // ignored on purpose
    }
  }
  return {
    info: (message) => write('INFO', message),
    error: (message, error) => {
      const detail = error === undefined ? '' : `: ${describe(error)}`;
      write('ERROR', message + detail);
    },
  };
}

function describe(error: unknown): string {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  return text.length > MAX_MESSAGE * 4 ? `${text.slice(0, MAX_MESSAGE * 4)}…` : text;
}

interface HandleHost {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handle(channel: string, listener: (...args: any[]) => unknown): void;
}

/**
 * Wraps `host.handle` so every handler logs its failures and the ones slower than `slowMs`.
 * Only the channel name, the duration and the error message are logged, never the payload.
 */
export function instrumentIpc(host: HandleHost, logger: Logger, slowMs = SLOW_IPC_MS): void {
  const original = host.handle.bind(host);
  host.handle = (channel, listener) => {
    original(channel, async (...args: unknown[]) => {
      const start = Date.now();
      try {
        return await listener(...args);
      } catch (error) {
        logger.error(`ipc ${channel} failed`, error instanceof Error ? error.message : error);
        throw error;
      } finally {
        const ms = Date.now() - start;
        if (ms >= slowMs) logger.info(`ipc ${channel} slow: ${ms} ms`);
      }
    });
  };
}
