import { mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initProject } from '../storage';
import { BUSY_MESSAGE, createResetLock, RESET_LOCKED_MESSAGE, resetNovel } from './reset';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kit-reset-'));
  await initProject(dir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const busy = (value: boolean) => ({ isBusy: () => value });
const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

describe('resetNovel', () => {
  it('refuses while an extraction call is in flight and moves nothing', async () => {
    const drop = vi.fn();
    await expect(
      resetNovel(dir, { engine: busy(true), runner: busy(false), drop }),
    ).rejects.toThrow(BUSY_MESSAGE);
    expect(BUSY_MESSAGE).toBe('Pausá o esperá a que termine la llamada en curso');
    expect(drop).not.toHaveBeenCalled();
    expect(await exists(join(dir, '.kit-backups'))).toBe(false);
    expect(await exists(join(dir, '.nexus', 'project.json'))).toBe(true);
  });

  it('refuses while a translation call is in flight and moves nothing', async () => {
    const drop = vi.fn();
    await expect(
      resetNovel(dir, { engine: busy(false), runner: busy(true), drop }),
    ).rejects.toThrow(BUSY_MESSAGE);
    expect(drop).not.toHaveBeenCalled();
    expect(await exists(join(dir, '.kit-backups'))).toBe(false);
  });

  it('drops the cached instances, then moves the folders', async () => {
    const order: string[] = [];
    const result = await resetNovel(
      dir,
      { engine: busy(false), runner: busy(false), drop: () => order.push('drop') },
      new Date(2026, 0, 2, 3, 4, 5),
    );
    expect(order).toEqual(['drop']);
    expect(result.backupDir).toBe(join(dir, '.kit-backups', '2026-01-02_03-04-05'));
    expect((await readdir(join(dir, '.kit-backups'))).length).toBe(1);
    expect(await exists(join(dir, '.nexus', 'project.json'))).toBe(true);
  });

  it('works when no engine or runner was ever created for the novel', async () => {
    const result = await resetNovel(dir, { drop: () => undefined });
    expect(result.moved).toEqual(['.nexus']);
  });

  it('reports the settings as kept', async () => {
    const result = await resetNovel(dir, { drop: () => undefined });
    expect(result.settings).toBe('kept');
  });
});

describe('reset lock', () => {
  it('rejects a second reset and engine/runner requests during the move, and works after release', async () => {
    const lock = createResetLock();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let entered!: () => void;
    const started = new Promise<void>((resolve) => (entered = resolve));
    const blockedRename = async (from: string, to: string) => {
      entered();
      await gate;
      await rename(from, to);
    };
    const first = lock.run(dir, () =>
      resetNovel(dir, { drop: () => undefined }, undefined, blockedRename),
    );
    await started;

    expect(RESET_LOCKED_MESSAGE).toBe('Reiniciando la novela, probá de nuevo en un momento');
    await expect(lock.run(dir, async () => 'x')).rejects.toThrow(RESET_LOCKED_MESSAGE);
    expect(() => lock.assertFree(dir)).toThrow(RESET_LOCKED_MESSAGE);
    expect(() => lock.assertFree(join(dir, 'otra'))).not.toThrow();

    release();
    const result = await first;
    expect(result.moved).toEqual(['.nexus']);
    expect(() => lock.assertFree(dir)).not.toThrow();
    await expect(lock.run(dir, async () => 'ok')).resolves.toBe('ok');
  });

  it('releases the lock when the reset fails', async () => {
    const lock = createResetLock();
    const failing = async () => {
      throw new Error('EPERM');
    };
    await expect(
      lock.run(dir, () => resetNovel(dir, { drop: () => undefined }, undefined, failing)),
    ).rejects.toThrow(/EPERM/);
    expect(() => lock.assertFree(dir)).not.toThrow();
  });
});
