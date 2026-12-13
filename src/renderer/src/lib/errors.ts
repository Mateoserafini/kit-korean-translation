/** Readable message from anything thrown, without Electron's IPC wrapper prefix. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
