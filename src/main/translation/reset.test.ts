import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initProject } from '../storage';
import { BUSY_MESSAGE, resetNovel } from './reset';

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
});
