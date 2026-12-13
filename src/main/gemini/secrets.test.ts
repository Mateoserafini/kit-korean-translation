import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSecrets, type SafeStorageLike } from './secrets';

function fakeSafeStorage(available = true): SafeStorageLike {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (s) => Buffer.from(s, 'utf8').reverse(),
    decryptString: (b) => Buffer.from(b).reverse().toString('utf8'),
  };
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'kkt-secrets-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('secrets', () => {
  it('round-trips the key and stores it encrypted', async () => {
    const s = createSecrets({ safeStorage: fakeSafeStorage(), userDataDir: dir });
    expect(await s.hasApiKey()).toBe(false);
    expect(await s.loadApiKey()).toBeNull();
    await s.saveApiKey('  my-key  ');
    expect(await s.hasApiKey()).toBe(true);
    expect(await s.loadApiKey()).toBe('my-key');
    const raw = await readFile(path.join(dir, 'api-key.bin'));
    expect(raw.toString('utf8')).not.toContain('my-key');
  });

  it('refuses to save when encryption is unavailable and writes nothing', async () => {
    const s = createSecrets({ safeStorage: fakeSafeStorage(false), userDataDir: dir });
    await expect(s.saveApiKey('my-key')).rejects.toThrow(/not available/);
    expect(await readdir(dir)).toEqual([]);
    expect(await s.hasApiKey()).toBe(false);
  });

  it('rejects an empty key', async () => {
    const s = createSecrets({ safeStorage: fakeSafeStorage(), userDataDir: dir });
    await expect(s.saveApiKey('   ')).rejects.toThrow(/empty/);
    expect(await readdir(dir)).toEqual([]);
  });

  it('clear removes the file and is idempotent', async () => {
    const s = createSecrets({ safeStorage: fakeSafeStorage(), userDataDir: dir });
    await s.saveApiKey('my-key');
    await s.clearApiKey();
    expect(await s.hasApiKey()).toBe(false);
    expect(await readdir(dir)).toEqual([]);
    await expect(s.clearApiKey()).resolves.toBeUndefined();
  });
});
