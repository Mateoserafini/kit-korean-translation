import { useCallback, useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import type { BatchSnapshot, ExportScope, Glossary } from '@core/index';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { useLoaded } from '@renderer/features/batches/useLoaded';
import { TYPE_LABEL } from '@renderer/features/entities/view';
import { errorMessage } from '@renderer/lib/errors';
import { cn } from '@renderer/lib/utils';
import { parseChapterInput, summarizeGlossary, toScope, type ScopeMode } from './scope';

interface Data {
  snapshots: BatchSnapshot[];
  bounds: { min: number; max: number } | null;
}

type Format = 'json' | 'md';

export function ExportScreen() {
  const { novel } = useNovel();
  if (!novel) return null;
  return <ExportView key={novel.path} novelPath={novel.path} />;
}

function ExportView({ novelPath }: { novelPath: string }) {
  const load = useCallback(async (): Promise<Data> => {
    const [snapshots, plan] = await Promise.all([
      window.api.project.listBatches(novelPath),
      window.api.project.listChapters(novelPath),
    ]);
    const numbers = plan.chapters.map((c) => c.number);
    return {
      snapshots: [...snapshots].sort((a, b) => a.batchId - b.batchId),
      bounds: numbers.length > 0 ? { min: numbers[0]!, max: numbers[numbers.length - 1]! } : null,
    };
  }, [novelPath]);
  const { state, retry } = useLoaded(novelPath, load);

  return (
    <>
      <ScreenHeader title="Exportar" />
      {state.status === 'loading' ? (
        <p role="status" className="text-muted-foreground p-5 text-sm">
          Cargando lotes…
        </p>
      ) : state.status === 'error' ? (
        <div className="space-y-3 p-5">
          <ErrorNotice title="No se pudo leer el proyecto" message={state.message} />
          <Button variant="outline" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      ) : (
        <ExportForm novelPath={novelPath} data={state.data} />
      )}
    </>
  );
}

const radioLabel =
  'flex cursor-pointer items-center gap-2 text-sm has-[:focus-visible]:ring-ring rounded-md has-[:focus-visible]:ring-2';

function ExportForm({ novelPath, data }: { novelPath: string; data: Data }) {
  const { snapshots, bounds } = data;
  const [mode, setMode] = useState<ScopeMode>('batch');
  const [batchChoice, setBatchChoice] = useState<number | null>(null);
  const [chapterText, setChapterText] = useState('');
  const [format, setFormat] = useState<Format>('json');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const batchId =
    snapshots.find((s) => s.batchId === batchChoice)?.batchId ??
    snapshots[snapshots.length - 1]?.batchId ??
    null;
  const chapter = bounds
    ? parseChapterInput(chapterText, bounds)
    : { ok: false as const, message: 'La novela no tiene capítulos.' };
  const scope = toScope(mode, batchId, chapter);
  const scopeKey = scope ? JSON.stringify(scope) : null;

  const [preview, setPreview] = useState<{
    key: string;
    result: { glossary: Glossary } | { error: string };
  } | null>(null);
  useEffect(() => {
    if (!scopeKey) return;
    let cancelled = false;
    const parsed = JSON.parse(scopeKey) as ExportScope;
    window.api.export
      .preview(novelPath, parsed)
      .then((glossary) => {
        if (!cancelled) setPreview({ key: scopeKey, result: { glossary } });
      })
      .catch((error: unknown) => {
        if (!cancelled) setPreview({ key: scopeKey, result: { error: errorMessage(error) } });
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, scopeKey]);
  const current = preview && preview.key === scopeKey ? preview.result : null;
  const summary = useMemo(
    () => (current && 'glossary' in current ? summarizeGlossary(current.glossary) : null),
    [current],
  );

  async function save() {
    if (!scope) return;
    setSaving(true);
    setSaved(null);
    setSaveError(null);
    try {
      const path = await window.api.export.save(novelPath, scope, format);
      if (path) setSaved(path);
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex-1 overflow-auto p-5">
      <div className="flex max-w-xl flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Alcance</legend>
          <label className={radioLabel}>
            <input
              type="radio"
              name="scope"
              checked={mode === 'batch'}
              onChange={() => setMode('batch')}
              disabled={snapshots.length === 0}
            />
            Un lote
          </label>
          {mode === 'batch' ? (
            snapshots.length === 0 ? (
              <p className="text-muted-foreground ml-6 text-xs">
                Todavía no hay lotes con entidades. Aprueba candidatos en el Bucle primero.
              </p>
            ) : (
              <select
                aria-label="Lote"
                value={batchId ?? ''}
                onChange={(e) => setBatchChoice(Number(e.target.value))}
                className="border-input bg-background focus-visible:ring-ring ml-6 h-9 w-fit rounded-md border px-2 text-sm outline-none focus-visible:ring-2"
              >
                {snapshots.map((s) => (
                  <option key={s.batchId} value={s.batchId}>
                    Lote {s.batchId} (caps. {s.fromChapter} a {s.toChapter},{' '}
                    {s.status === 'closed' ? 'cerrado' : 'abierto'})
                  </option>
                ))}
              </select>
            )
          ) : null}
          <label className={radioLabel}>
            <input
              type="radio"
              name="scope"
              checked={mode === 'untilChapter'}
              onChange={() => setMode('untilChapter')}
              disabled={!bounds}
            />
            Hasta el capítulo…
          </label>
          {mode === 'untilChapter' && bounds ? (
            <div className="ml-6 flex flex-col gap-1">
              <label htmlFor="until-chapter" className="text-muted-foreground text-xs">
                Capítulo ({bounds.min} a {bounds.max})
              </label>
              <Input
                id="until-chapter"
                inputMode="numeric"
                className="w-40"
                value={chapterText}
                aria-invalid={chapterText !== '' && !chapter.ok}
                aria-describedby="until-chapter-help"
                onChange={(e) => setChapterText(e.target.value)}
              />
              <p
                id="until-chapter-help"
                className={cn(
                  'text-xs',
                  chapterText !== '' && !chapter.ok ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {chapterText !== '' && !chapter.ok
                  ? chapter.message
                  : 'Incluye solo lo que aparece hasta ese capítulo, sin adelantos.'}
              </p>
            </div>
          ) : null}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Formato</legend>
          <label className={radioLabel}>
            <input
              type="radio"
              name="format"
              checked={format === 'json'}
              onChange={() => setFormat('json')}
            />
            JSON
          </label>
          <label className={radioLabel}>
            <input
              type="radio"
              name="format"
              checked={format === 'md'}
              onChange={() => setFormat('md')}
            />
            Markdown
          </label>
        </fieldset>

        <section aria-label="Vista previa" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Vista previa</h2>
          {!scope ? (
            <p className="text-muted-foreground text-sm">
              Elige un alcance válido para ver el resumen.
            </p>
          ) : current === null ? (
            <p role="status" className="text-muted-foreground text-sm">
              Calculando…
            </p>
          ) : 'error' in current ? (
            <ErrorNotice title="No se pudo armar el glosario" message={current.error} />
          ) : summary ? (
            <>
              <p className="text-sm">
                {summary.total} entradas hasta el capítulo {current.glossary.toChapter}
                {summary.byType.length > 0
                  ? ': ' + summary.byType.map((t) => `${t.count} ${TYPE_LABEL[t.type]}`).join(', ')
                  : ''}
                .
              </p>
              {summary.warnings.length > 0 ? (
                <div role="status" className="text-status-duplicate text-xs">
                  <p className="font-medium">
                    {summary.warnings.length === 1
                      ? '1 advertencia'
                      : `${summary.warnings.length} advertencias`}
                  </p>
                  <ul className="list-disc pl-4">
                    {summary.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}
        </section>

        <div className="flex flex-col gap-2">
          <Button className="w-fit" disabled={!scope || saving} onClick={() => void save()}>
            <Save aria-hidden="true" />
            {saving ? 'Guardando…' : 'Guardar…'}
          </Button>
          {saved ? (
            <p role="status" className="text-status-match text-sm break-all">
              Guardado en {saved}
            </p>
          ) : null}
          {saveError ? <ErrorNotice title="No se pudo guardar" message={saveError} /> : null}
        </div>
      </div>
    </div>
  );
}
