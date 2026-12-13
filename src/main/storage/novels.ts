import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { readJsonFile, writeJsonFile } from './fsutil';

export const NovelEntry = z.object({
  path: z.string().min(1),
  title: z.string().min(1),
  lastOpenedAt: z.string().min(1),
});
export type NovelEntry = z.infer<typeof NovelEntry>;

const NovelList = z.object({ version: z.literal(1), novels: z.array(NovelEntry) });

const listPath = (appDataDir: string) => join(appDataDir, 'novels.json');
const key = (p: string) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));

export async function listNovels(appDataDir: string): Promise<NovelEntry[]> {
  return (await readJsonFile(listPath(appDataDir), NovelList))?.novels ?? [];
}

async function save(appDataDir: string, novels: NovelEntry[]): Promise<NovelEntry[]> {
  return (await writeJsonFile(listPath(appDataDir), NovelList, { version: 1, novels })).novels;
}

/** Adds a novel folder, or refreshes `lastOpenedAt` when it is already in the list (no duplicates). */
export async function addNovel(
  appDataDir: string,
  novelDir: string,
  now: Date = new Date(),
): Promise<NovelEntry> {
  const path = resolve(novelDir);
  const novels = await listNovels(appDataDir);
  const existing = novels.find((n) => key(n.path) === key(path));
  const entry: NovelEntry = {
    path: existing?.path ?? path,
    title: existing?.title ?? (basename(path) || path),
    lastOpenedAt: now.toISOString(),
  };
  await save(
    appDataDir,
    existing ? novels.map((n) => (n === existing ? entry : n)) : [...novels, entry],
  );
  return entry;
}

export async function removeNovel(appDataDir: string, novelDir: string): Promise<NovelEntry[]> {
  const novels = await listNovels(appDataDir);
  return save(
    appDataDir,
    novels.filter((n) => key(n.path) !== key(novelDir)),
  );
}

/** Marks a remembered novel as just opened. Throws when it is not in the list. */
export async function touchNovel(
  appDataDir: string,
  novelDir: string,
  now: Date = new Date(),
): Promise<NovelEntry> {
  const novels = await listNovels(appDataDir);
  const existing = novels.find((n) => key(n.path) === key(novelDir));
  if (!existing) throw new Error(`Novel not in the list: ${novelDir}`);
  return addNovel(appDataDir, existing.path, now);
}

/** The remembered path matching `novelDir`, or null. Used to validate renderer input. */
export async function findNovel(appDataDir: string, novelDir: string): Promise<string | null> {
  const found = (await listNovels(appDataDir)).find((n) => key(n.path) === key(novelDir));
  return found?.path ?? null;
}
