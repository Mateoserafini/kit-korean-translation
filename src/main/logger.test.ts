import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger, instrumentIpc } from './logger';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kit-log-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const read = (name = 'main.log') => readFileSync(join(dir, name), 'utf8');

describe('createLogger', () => {
  it('appends timestamped lines, creating the folder', () => {
    const log = createLogger(join(dir, 'logs'), 100_000, () => new Date('2026-01-02T03:04:05Z'));
    log.info('startup');
    log.error('boom', new Error('bad'));
    const text = readFileSync(join(dir, 'logs', 'main.log'), 'utf8');
    expect(text).toContain('2026-01-02T03:04:05.000Z INFO startup\n');
    expect(text).toMatch(/ERROR boom: Error: bad/);
  });

  it('rotates past the cap keeping one old file', () => {
    const log = createLogger(dir, 200);
    for (let i = 0; i < 20; i++) log.info(`line-${i} ${'x'.repeat(30)}`);
    expect(existsSync(join(dir, 'main.log.1'))).toBe(true);
    expect(existsSync(join(dir, 'main.log.2'))).toBe(false);
    expect(read().length).toBeLessThanOrEqual(200);
    expect(read()).toContain('line-19');
  });
});

describe('instrumentIpc', () => {
  function host() {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    return {
      handlers,
      handle(channel: string, fn: (...args: unknown[]) => unknown) {
        handlers.set(channel, fn);
      },
    };
  }

  it('logs failures (channel and message, not the payload) and rethrows', async () => {
    const h = host();
    instrumentIpc(h, createLogger(dir));
    h.handle('a:b', () => Promise.reject(new Error('nope')));
    await expect((h.handlers.get('a:b') as (...a: unknown[]) => unknown)('SECRET')).rejects.toThrow(
      'nope',
    );
    expect(read()).toContain('ipc a:b failed: nope');
    expect(read()).not.toContain('SECRET');
  });

  it('logs slow handlers only', async () => {
    const h = host();
    instrumentIpc(h, createLogger(dir), 20);
    h.handle('fast', () => 1);
    h.handle('slow', () => new Promise((r) => setTimeout(() => r(2), 40)));
    expect(await (h.handlers.get('fast') as () => unknown)()).toBe(1);
    expect(await (h.handlers.get('slow') as () => unknown)()).toBe(2);
    expect(read()).toMatch(/ipc slow slow: \d+ ms/);
    expect(read()).not.toContain('ipc fast');
  });
});
