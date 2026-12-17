import { randomBytes } from 'node:crypto';
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { ZodType } from 'zod';

export function isNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}

/** Writes through a temp file in the same directory and renames it, so a crash never leaves a half-written file. */
export async function writeFileAtomic(path: string, data: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    await writeFile(temp, data, 'utf8');
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

/**
 * Writes a file that must not exist yet: the content goes to a temp file that is hard-linked to `path`,
 * so a crash never leaves a half-written file and an existing file is never replaced (throws EEXIST).
 */
export async function writeFileNew(path: string, data: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    await writeFile(temp, data, 'utf8');
    await link(temp, path);
  } finally {
    await unlink(temp).catch(() => undefined);
  }
}

/** Reads and validates a JSON file. Returns null when it does not exist; throws naming the file when invalid. */
export async function readJsonFile<T>(path: string, schema: ZodType<T>): Promise<T | null> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`Invalid JSON in ${path}: ${(error as Error).message}`, { cause: error });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error(`Invalid content in ${path}: ${parsed.error.message}`);
  return parsed.data;
}

/**
 * Validates, then writes atomically. Nothing is written when validation fails,
 * and an existing corrupt file is never replaced silently: it must be fixed by hand.
 */
export async function writeJsonFile<T>(
  path: string,
  schema: ZodType<T>,
  value: unknown,
): Promise<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(`Refusing to write invalid content to ${path}: ${parsed.error.message}`);
  await readJsonFile(path, schema);
  await writeFileAtomic(path, JSON.stringify(parsed.data, null, 2) + '\n');
  return parsed.data;
}
