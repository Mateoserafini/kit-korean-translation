import { useCallback, useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { errorMessage } from '@renderer/lib/errors';

type Loaded =
  { status: 'loading' } | { status: 'ready'; saved: string } | { status: 'error'; message: string };

/** Editor for the novel's `style-guide.md`. Mount with `key={novelPath}` so state resets per novel. */
export function StyleGuideScreen({ novelPath }: { novelPath: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    window.api.project
      .getStyleGuide(novelPath)
      .then((value) => {
        if (cancelled) return;
        setText(value);
        setLoaded({ status: 'ready', saved: value });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, reloadKey]);

  const dirty = loaded.status === 'ready' && text !== loaded.saved;

  const save = useCallback(async () => {
    if (loaded.status !== 'ready' || text === loaded.saved || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await window.api.project.setStyleGuide(novelPath, text);
      setLoaded({ status: 'ready', saved: text });
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [loaded, text, saving, novelPath]);

  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <ScreenHeader title="Guía de estilo">
        {loaded.status === 'ready' ? (
          <span
            role="status"
            className={dirty ? 'text-status-duplicate text-xs' : 'text-muted-foreground text-xs'}
          >
            {saving ? 'Guardando…' : dirty ? 'Cambios sin guardar' : 'Guardado'}
          </span>
        ) : null}
        <Button onClick={() => void save()} disabled={!dirty || saving}>
          <Save aria-hidden="true" />
          Guardar
          <kbd className="text-muted-foreground font-mono text-[11px]">Ctrl+S</kbd>
        </Button>
      </ScreenHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
        {saveError ? <ErrorNotice title="No se pudo guardar la guía" message={saveError} /> : null}
        {loaded.status === 'loading' ? (
          <p role="status" className="text-muted-foreground text-sm">
            Cargando guía de estilo…
          </p>
        ) : loaded.status === 'error' ? (
          <div className="space-y-3">
            <ErrorNotice title="No se pudo leer la guía de estilo" message={loaded.message} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoaded({ status: 'loading' });
                setReloadKey((k) => k + 1);
              }}
            >
              Reintentar
            </Button>
          </div>
        ) : (
          <>
            <label htmlFor="style-guide" className="text-muted-foreground text-xs">
              Se envía a Gemini en cada extracción. Escríbela en Markdown.
            </label>
            <textarea
              id="style-guide"
              value={text}
              onChange={(event) => setText(event.target.value)}
              spellCheck={false}
              placeholder="Todavía no hay guía de estilo para esta novela."
              className="border-input focus-visible:ring-ring min-h-0 w-full flex-1 resize-none rounded-md border bg-transparent p-3 font-mono text-sm outline-none focus-visible:ring-2"
            />
          </>
        )}
      </div>
    </>
  );
}
