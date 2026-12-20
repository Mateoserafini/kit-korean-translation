import { useCallback, useEffect, useState } from 'react';
import type { ProjectConfig } from '@core/index';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { errorMessage } from '@renderer/lib/errors';
import { isResetConfirmed, parseModel, RESET_WORD, withModel } from './model';

export function SettingsScreen() {
  const { novel } = useNovel();
  return (
    <>
      <ScreenHeader title="Ajustes" />
      <div className="flex-1 overflow-auto p-5">
        <div className="flex max-w-xl flex-col gap-8">
          <ApiKeySection />
          {novel ? (
            <>
              <NovelSection key={novel.path} novelPath={novel.path} title={novel.title} />
              <ResetSection key={`reset-${novel.path}`} novelPath={novel.path} />
            </>
          ) : (
            <NovelSectionDisabled />
          )}
        </div>
      </div>
    </>
  );
}

function ApiKeySection() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    window.api.gemini
      .hasKey()
      .then((value) => {
        setHasKey(value);
        setLoadError(null);
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
  }, []);
  useEffect(refresh, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setKey('');
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="key-title" className="flex flex-col gap-3">
      <h2 id="key-title" className="text-base font-semibold">
        Clave de API de Gemini
      </h2>
      <p role="status" className="text-sm">
        {loadError ? (
          <span className="text-destructive">No se pudo comprobar la clave: {loadError}</span>
        ) : hasKey === null ? (
          <span className="text-muted-foreground">Comprobando…</span>
        ) : hasKey ? (
          <span className="text-status-match">Clave guardada</span>
        ) : (
          <span className="text-muted-foreground">Clave no guardada</span>
        )}
      </p>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim() !== '') void run(() => window.api.gemini.saveKey(key.trim()));
        }}
      >
        <label htmlFor="api-key" className="text-muted-foreground text-xs">
          {hasKey ? 'Reemplazar la clave' : 'Pega tu clave'}
        </label>
        <Input
          id="api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || key.trim() === ''}>
            Guardar clave
          </Button>
          {hasKey ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void run(() => window.api.gemini.clearKey())}
            >
              Borrar clave
            </Button>
          ) : null}
        </div>
      </form>
      {error ? <ErrorNotice title="No se pudo actualizar la clave" message={error} /> : null}
      <p className="text-muted-foreground text-xs">
        La clave se guarda cifrada con el sistema operativo y nunca en la carpeta de la novela ni en
        los logs. La app no la muestra de nuevo.
      </p>
    </section>
  );
}

type Loaded =
  | { status: 'loading' }
  | { status: 'ready'; config: ProjectConfig }
  | { status: 'error'; message: string };

function NovelSection({ novelPath, title }: { novelPath: string; title: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    window.api.project
      .getConfig(novelPath)
      .then((config) => {
        if (!cancelled) setLoaded({ status: 'ready', config });
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoaded({ status: 'error', message: errorMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, reloadKey]);

  return (
    <section aria-labelledby="novel-title" className="flex flex-col gap-3">
      <h2 id="novel-title" className="text-base font-semibold">
        Novela: {title}
      </h2>
      {loaded.status === 'loading' ? (
        <p role="status" className="text-muted-foreground text-sm">
          Cargando configuración…
        </p>
      ) : loaded.status === 'error' ? (
        <div className="space-y-3">
          <ErrorNotice title="No se pudo leer la configuración" message={loaded.message} />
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
        <ConfigForm
          novelPath={novelPath}
          config={loaded.config}
          onSaved={(config) => setLoaded({ status: 'ready', config })}
        />
      )}
    </section>
  );
}

function ConfigForm({
  novelPath,
  config,
  onSaved,
}: {
  novelPath: string;
  config: ProjectConfig;
  onSaved(config: ProjectConfig): void;
}) {
  const [model, setModel] = useState(config.model);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const parsed = parseModel(model);
  const dirty = model.trim() !== config.model;

  async function save() {
    if (!parsed.ok) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      onSaved(await window.api.project.setConfig(novelPath, withModel(config, parsed.model)));
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor="model" className="text-muted-foreground text-xs">
          Modelo de Gemini (por defecto gemini-4-hydrogen)
        </label>
        <Input
          id="model"
          value={model}
          aria-invalid={!parsed.ok}
          aria-describedby="model-help"
          onChange={(e) => {
            setModel(e.target.value);
            setDone(false);
          }}
        />
        <p id="model-help" className={parsed.ok ? 'sr-only' : 'text-destructive text-xs'}>
          {parsed.ok ? 'Modelo válido.' : parsed.message}
        </p>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !parsed.ok || !dirty}>
            Guardar modelo
          </Button>
          {done ? (
            <span role="status" className="text-status-match text-xs">
              Guardado
            </span>
          ) : null}
        </div>
      </form>
      {error ? <ErrorNotice title="No se pudo guardar el modelo" message={error} /> : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Tramo</dt>
        <dd>{config.chunkSize} capítulos por llamada</dd>
        <dt className="text-muted-foreground">Lote</dt>
        <dd>{config.batchSize} capítulos por glosario congelado</dd>
      </dl>
      <p className="text-muted-foreground text-xs">
        Estos tamaños no se cambian desde la app: con lotes ya empezados, otro tamaño descuadraría
        los glosarios congelados.
      </p>
    </>
  );
}

function ResetSection({ novelPath }: { novelPath: string }) {
  const { reload } = useNovel();
  const [armed, setArmed] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backupDir, setBackupDir] = useState<string | null>(null);
  const [settingsReset, setSettingsReset] = useState(false);

  async function reset() {
    setBusy(true);
    setError(null);
    setBackupDir(null);
    setSettingsReset(false);
    try {
      const result = await window.api.project.reset(novelPath);
      setBackupDir(result.backupDir);
      setSettingsReset(result.settings === 'defaults');
      setArmed(false);
      setWord('');
      reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="reset-title" className="flex flex-col gap-3">
      <h2 id="reset-title" className="text-base font-semibold">
        Reiniciar novela
      </h2>
      <p className="text-muted-foreground text-sm">
        Para volver a empezar de cero. Mueve <code>.nexus</code> (glosario, lotes, estado del bucle,
        logs y costos) y la carpeta de traducciones a <code>.kit-backups/&lt;fecha&gt;</code> dentro
        de la carpeta de la novela. No se borra nada y los capítulos nunca se tocan.
      </p>
      {!armed ? (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setArmed(true);
              setBackupDir(null);
              setError(null);
            }}
          >
            Reiniciar novela…
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (isResetConfirmed(word)) void reset();
          }}
        >
          <label htmlFor="reset-word" className="text-muted-foreground text-xs">
            Escribe {RESET_WORD} para confirmar
          </label>
          <Input
            id="reset-word"
            autoComplete="off"
            spellCheck={false}
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={busy || !isResetConfirmed(word)}>
              Reiniciar ahora
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setArmed(false);
                setWord('');
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {backupDir ? (
        <p role="status" className="text-status-match text-sm">
          Novela reiniciada. Lo anterior quedó en <code className="break-all">{backupDir}</code>
        </p>
      ) : null}
      {backupDir && settingsReset ? (
        <p role="status" className="text-muted-foreground text-sm">
          No había una configuración válida de la novela, así que se usaron los valores por defecto
          (modelo, tamaños y traducción). La anterior quedó en el respaldo.
        </p>
      ) : null}
      {error ? <ErrorNotice title="No se pudo reiniciar la novela" message={error} /> : null}
    </section>
  );
}

function NovelSectionDisabled() {
  return (
    <section aria-labelledby="novel-title" className="flex flex-col gap-3">
      <h2 id="novel-title" className="text-base font-semibold">
        Novela
      </h2>
      <label htmlFor="model-off" className="text-muted-foreground text-xs">
        Modelo de Gemini
      </label>
      <Input id="model-off" value="gemini-4-hydrogen" disabled readOnly />
      <p className="text-muted-foreground text-xs">
        El modelo se guarda por novela. Selecciona una novela en «Novelas» para cambiarlo.
      </p>
    </section>
  );
}
