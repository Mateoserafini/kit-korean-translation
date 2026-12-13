import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';
import type { NovelEntry } from '@renderer/lib/types';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Badge } from '@renderer/components/ui/badge';
import { Button } from '@renderer/components/ui/button';
import { errorMessage } from '@renderer/lib/errors';

type Loaded =
  | { status: 'loading' }
  | { status: 'ready'; entries: NovelEntry[] }
  | { status: 'error'; message: string };

export function NovelsScreen({ onOpened }: { onOpened(): void }) {
  const { novel, chapters, select, clear } = useNovel();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => {
    setLoaded({ status: 'loading' });
    window.api.novels
      .list()
      .then((entries) => setLoaded({ status: 'ready', entries }))
      .catch((error: unknown) => setLoaded({ status: 'error', message: errorMessage(error) }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    window.api.novels
      .list()
      .then((entries) => {
        if (!cancelled) setLoaded({ status: 'ready', entries });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function openFolder() {
    setActionError(null);
    setBusy(true);
    try {
      const entry = await window.api.novels.openFolder();
      if (entry) {
        select(entry);
        onOpened();
        reload();
      }
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: NovelEntry) {
    setActionError(null);
    setBusy(true);
    try {
      const entries = await window.api.novels.remove(entry.path);
      setLoaded({ status: 'ready', entries });
      setConfirming(null);
      if (novel?.path === entry.path) clear();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ScreenHeader title="Novelas">
        <Button onClick={() => void openFolder()} disabled={busy}>
          <FolderOpen aria-hidden="true" />
          Abrir carpeta
        </Button>
      </ScreenHeader>
      <div className="flex-1 space-y-4 overflow-auto p-5">
        {actionError ? (
          <ErrorNotice title="No se pudo completar la acción" message={actionError} />
        ) : null}
        {loaded.status === 'loading' ? (
          <p role="status" className="text-muted-foreground text-sm">
            Cargando novelas…
          </p>
        ) : loaded.status === 'error' ? (
          <div className="space-y-3">
            <ErrorNotice title="No se pudo leer la lista de novelas" message={loaded.message} />
            <Button variant="outline" size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        ) : loaded.entries.length === 0 ? (
          <div className="border-border max-w-prose space-y-2 rounded-lg border p-5">
            <h2 className="text-base font-semibold">Todavía no hay novelas</h2>
            <p className="text-muted-foreground text-sm">
              Cada novela es una carpeta con sus capítulos en archivos <code>.txt</code> con nombre{' '}
              <code className="font-mono">Chapter - N - ...</code>, por ejemplo{' '}
              <code className="font-mono">Chapter - 1 - 마법을 만나다 (1).txt</code>. Usa «Abrir
              carpeta» para elegir una.
            </p>
          </div>
        ) : (
          <ul aria-label="Novelas recordadas" className="space-y-2">
            {loaded.entries.map((entry) => {
              const selected = novel?.path === entry.path;
              return (
                <li
                  key={entry.path}
                  className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold">
                      <span className="truncate">{entry.title}</span>
                      {selected ? (
                        <Badge variant="outline" className="text-status-match">
                          Seleccionada
                        </Badge>
                      ) : null}
                    </p>
                    <p
                      className="text-muted-foreground truncate font-mono text-xs"
                      title={entry.path}
                    >
                      {entry.path}
                    </p>
                    {selected && chapters ? (
                      <p className="text-xs" role="status">
                        {chapters.status === 'loading' ? (
                          <span className="text-muted-foreground">Leyendo capítulos…</span>
                        ) : chapters.status === 'ready' ? (
                          <span className="text-muted-foreground">
                            {chapters.count.toLocaleString('es')} capítulos
                          </span>
                        ) : (
                          <span className="text-destructive">{chapters.message}</span>
                        )}
                      </p>
                    ) : null}
                  </div>
                  {confirming === entry.path ? (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      role="group"
                      aria-label="Confirmar"
                    >
                      <p className="text-muted-foreground max-w-xs text-xs">
                        Solo se quita de la lista; la carpeta y sus archivos no se borran.
                      </p>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={() => void remove(entry)}
                      >
                        Quitar de la lista
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirming(null)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Button
                        variant={selected ? 'secondary' : 'default'}
                        size="sm"
                        disabled={selected}
                        onClick={() => {
                          select(entry);
                          onOpened();
                        }}
                      >
                        {selected ? 'En uso' : 'Seleccionar'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Quitar ${entry.title} de la lista`}
                        onClick={() => setConfirming(entry.path)}
                      >
                        <Trash2 aria-hidden="true" />
                        Quitar
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
