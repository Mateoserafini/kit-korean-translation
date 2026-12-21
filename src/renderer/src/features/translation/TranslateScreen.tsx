import { useCallback, useEffect, useMemo, useState } from 'react';
import { Languages, Pause, Play, Square } from 'lucide-react';
import type { TranslationStatus } from '../../../../preload/api';
import type { ScreenId } from '@renderer/app/navigation';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { errorMessage } from '@renderer/lib/errors';
import { cn } from '@renderer/lib/utils';
import type { Loaded } from '@renderer/features/batches/useLoaded';
import { ChapterTable, BatchTable } from './ChapterTable';
import { ChapterPreview } from './ChapterPreview';
import {
  batchSummaries,
  costLine,
  countScope,
  formatTokens,
  modelLine,
  progressOf,
  rangeLabel,
  resolveScope,
  skipSummary,
  startBlocker,
  type ScopeInput,
} from './translation-logic';

type Mode = ScopeInput['mode'];

export function TranslateScreen({ onNavigate }: { onNavigate?: (screen: ScreenId) => void }) {
  const { novel } = useNovel();
  if (!novel) return null;
  return <TranslateView key={novel.path} novelPath={novel.path} onNavigate={onNavigate} />;
}

/** Loads the translation status and keeps it fresh from `translation:updated` pushes of this novel. */
function useTranslationStatus(novelPath: string) {
  const [state, setState] = useState<Loaded<TranslationStatus>>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    window.api.translation
      .status(novelPath)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, tick]);

  useEffect(
    () =>
      window.api.translation.onUpdated((update) => {
        if (update.novelDir === novelPath) setState({ status: 'ready', data: update.status });
      }),
    [novelPath],
  );

  const setStatus = useCallback(
    (data: TranslationStatus) => setState({ status: 'ready', data }),
    [],
  );
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setTick((t) => t + 1);
  }, []);
  return { state, setStatus, retry };
}

function TranslateView({
  novelPath,
  onNavigate,
}: {
  novelPath: string;
  onNavigate?: (screen: ScreenId) => void;
}) {
  const { state, setStatus, retry } = useTranslationStatus(novelPath);
  const data = state.status === 'ready' ? state.data : null;
  const closed = data ? data.chapters.filter((c) => c.batchClosed).length : 0;

  return (
    <>
      <ScreenHeader title="Traducir">
        {data ? (
          <span className="text-muted-foreground text-xs">
            {closed.toLocaleString('es-AR')} de {data.chapters.length.toLocaleString('es-AR')}{' '}
            capítulos en lotes cerrados
          </span>
        ) : null}
      </ScreenHeader>
      {state.status === 'loading' ? (
        <p role="status" className="text-muted-foreground p-5 text-sm">
          Cargando estado de la traducción…
        </p>
      ) : state.status === 'error' ? (
        <div className="space-y-3 p-5">
          <ErrorNotice title="No se pudo leer el estado" message={state.message} />
          <Button variant="outline" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      ) : state.data.chapters.length === 0 ? (
        <div className="p-5">
          <p className="text-muted-foreground max-w-prose text-sm">
            La carpeta no tiene capítulos con nombre{' '}
            <code className="font-mono">Chapter - N - ...</code>, así que no hay nada para traducir.
          </p>
        </div>
      ) : (
        <TranslateForm
          novelPath={novelPath}
          status={state.data}
          onStatus={setStatus}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}

const radioLabel =
  'flex cursor-pointer items-center gap-2 text-sm has-[:focus-visible]:ring-ring rounded-md has-[:focus-visible]:ring-2';
const selectClass =
  'border-input bg-background focus-visible:ring-ring h-9 w-fit rounded-md border px-2 text-sm outline-none focus-visible:ring-2';

function TranslateForm({
  novelPath,
  status,
  onStatus,
  onNavigate,
}: {
  novelPath: string;
  status: TranslationStatus;
  onStatus(status: TranslationStatus): void;
  onNavigate?: (screen: ScreenId) => void;
}) {
  const { chapters, runner, config, totals } = status;
  const [mode, setMode] = useState<Mode>('chapter');
  const [chapterText, setChapterText] = useState('');
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [batchChoice, setBatchChoice] = useState<number | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string | null>(null);
  const [previewChapter, setPreviewChapter] = useState<number | null>(null);

  const batches = useMemo(() => batchSummaries(chapters), [chapters]);
  const closedBatches = batches.filter((b) => b.closed);
  const batchId =
    closedBatches.find((b) => b.batchId === batchChoice)?.batchId ??
    closedBatches[0]?.batchId ??
    null;

  const input: ScopeInput =
    mode === 'chapter'
      ? { mode, chapter: chapterText }
      : mode === 'range'
        ? { mode, from: fromText, to: toText }
        : { mode, batchId };
  const scope = resolveScope(input, chapters);
  const counts = scope.ok ? countScope(scope.numbers, chapters, runner) : null;
  const typed =
    (mode === 'chapter' && chapterText !== '') ||
    (mode === 'range' && (fromText !== '' || toText !== ''));
  const scopeError = !scope.ok && (mode === 'batch' || typed) ? scope.message : null;

  const savedTitle = config.spanishTitle ?? '';
  const title = titleDraft ?? savedTitle;
  const titleDirty = title.trim() !== savedTitle;
  const blocker = startBlocker(title, counts?.translatable ?? 0);
  const progress = progressOf(runner);
  const active = runner.running || runner.queue.length > 0 || runner.current !== null;

  async function act(action: () => Promise<TranslationStatus | void>) {
    setBusy(true);
    setActionError(null);
    try {
      const next = await action();
      if (next) onStatus(next);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const saveTitle = () =>
    act(async () => {
      const next = await window.api.translation.setConfig(novelPath, {
        spanishTitle: title.trim(),
      });
      setTitleDraft(null);
      return next;
    });

  const start = () =>
    act(async () => {
      if (!scope.ok) return;
      setSkipped(null);
      if (titleDirty) {
        onStatus(await window.api.translation.setConfig(novelPath, { spanishTitle: title.trim() }));
        setTitleDraft(null);
      }
      const result = await window.api.translation.start(novelPath, scope.numbers);
      const parts = skipSummary(result.skipped);
      setSkipped(
        `Se encolaron ${result.queued.length} capítulos.` +
          (parts.length > 0 ? ` Omitidos: ${parts.join(', ')}.` : ''),
      );
      return result.status;
    });

  const previewInfo = chapters.find((c) => c.number === previewChapter);
  const previewFile = previewInfo?.translatedFile;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] overflow-hidden">
      <div className="flex min-h-0 flex-col gap-6 overflow-auto p-5">
        <p className="text-muted-foreground max-w-prose text-sm">
          Solo se traducen capítulos de lotes cerrados, con el glosario congelado de su lote.
          {onNavigate ? (
            <>
              {' '}
              Para habilitar más capítulos, cierra lotes en{' '}
              <button
                type="button"
                className="text-primary focus-visible:ring-ring rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2"
                onClick={() => onNavigate('batches')}
              >
                Lotes
              </button>
              .
            </>
          ) : null}
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Alcance</legend>
          <label className={radioLabel}>
            <input
              type="radio"
              name="scope"
              checked={mode === 'chapter'}
              onChange={() => setMode('chapter')}
            />
            Un capítulo
          </label>
          {mode === 'chapter' ? (
            <Input
              aria-label="Número de capítulo"
              inputMode="numeric"
              className="ml-6 w-40"
              value={chapterText}
              aria-invalid={scopeError !== null}
              onChange={(e) => setChapterText(e.target.value)}
            />
          ) : null}
          <label className={radioLabel}>
            <input
              type="radio"
              name="scope"
              checked={mode === 'range'}
              onChange={() => setMode('range')}
            />
            Rango
          </label>
          {mode === 'range' ? (
            <div className="ml-6 flex items-center gap-2">
              <Input
                aria-label="Desde el capítulo"
                placeholder="Desde"
                inputMode="numeric"
                className="w-28"
                value={fromText}
                aria-invalid={scopeError !== null}
                onChange={(e) => setFromText(e.target.value)}
              />
              <Input
                aria-label="Hasta el capítulo"
                placeholder="Hasta"
                inputMode="numeric"
                className="w-28"
                value={toText}
                aria-invalid={scopeError !== null}
                onChange={(e) => setToText(e.target.value)}
              />
            </div>
          ) : null}
          <label className={radioLabel}>
            <input
              type="radio"
              name="scope"
              checked={mode === 'batch'}
              onChange={() => setMode('batch')}
              disabled={closedBatches.length === 0}
            />
            Lote cerrado
          </label>
          {mode === 'batch' ? (
            <select
              aria-label="Lote cerrado"
              value={batchId ?? ''}
              onChange={(e) => setBatchChoice(Number(e.target.value))}
              className={cn(selectClass, 'ml-6')}
            >
              {closedBatches.map((b) => (
                <option key={b.batchId} value={b.batchId}>
                  Lote {b.batchId} ({rangeLabel(b.fromChapter, b.toChapter)}, {b.translated} de{' '}
                  {b.total} traducidos)
                </option>
              ))}
            </select>
          ) : null}
          {closedBatches.length === 0 ? (
            <p className="text-muted-foreground ml-6 text-xs">
              Todavía no hay lotes cerrados. Cierra un lote en Lotes para poder traducirlo.
            </p>
          ) : null}
          {scopeError ? (
            <p role="alert" className="text-destructive ml-6 text-xs">
              {scopeError}
            </p>
          ) : null}
          {counts ? (
            <p role="status" className="ml-6 text-sm">
              Se traducirán {counts.translatable} de{' '}
              {counts.translatable +
                counts.batchOpen +
                counts.alreadyTranslated +
                counts.alreadyQueued}{' '}
              capítulos.
              {counts.batchOpen + counts.alreadyTranslated + counts.alreadyQueued > 0
                ? ` Se omiten: ${[
                    counts.batchOpen > 0 ? `${counts.batchOpen} de lote abierto` : null,
                    counts.alreadyTranslated > 0
                      ? `${counts.alreadyTranslated} ya traducidos`
                      : null,
                    counts.alreadyQueued > 0 ? `${counts.alreadyQueued} ya en cola` : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}.`
                : ''}
            </p>
          ) : null}
        </fieldset>

        <section aria-label="Configuración" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Configuración</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="spanish-title" className="text-muted-foreground text-xs">
              Título en español (va en el nombre de cada archivo)
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="spanish-title"
                className="max-w-sm"
                value={title}
                aria-invalid={title.trim() === ''}
                onChange={(e) => setTitleDraft(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !titleDirty || title.trim() === ''}
                onClick={() => void saveTitle()}
              >
                Guardar título
              </Button>
            </div>
            {title.trim() === '' ? (
              <p role="alert" className="text-destructive text-xs">
                No se pudo inferir el título de las traducciones existentes. Escríbelo para poder
                traducir.
              </p>
            ) : null}
          </div>
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Carpeta de salida</dt>
            <dd className="break-all">
              <code className="font-mono">{config.outputDir}</code>
              <span className="text-muted-foreground text-xs">
                {' '}
                (dentro de la carpeta de la novela)
              </span>
            </dd>
            <dt className="text-muted-foreground">Referencia en inglés</dt>
            <dd className="break-all">
              {config.englishDir ? (
                <code className="font-mono">{config.englishDir}</code>
              ) : (
                <span className="text-muted-foreground">No encontrada</span>
              )}
            </dd>
          </dl>
        </section>

        <section aria-label="Ejecución" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Ejecución</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || blocker !== null || !scope.ok} onClick={() => void start()}>
              <Languages aria-hidden="true" />
              Traducir
            </Button>
            {active ? (
              <>
                {runner.paused ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(() => window.api.translation.resume(novelPath))}
                  >
                    <Play aria-hidden="true" />
                    Reanudar
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(() => window.api.translation.pause(novelPath))}
                  >
                    <Pause aria-hidden="true" />
                    Pausar
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void act(() => window.api.translation.cancel(novelPath))}
                >
                  <Square aria-hidden="true" />
                  Cancelar
                </Button>
              </>
            ) : null}
          </div>
          {blocker && scope.ok ? (
            <p role="status" className="text-status-duplicate text-sm">
              {blocker}
            </p>
          ) : null}
          {actionError ? (
            <ErrorNotice title="No se pudo completar la acción" message={actionError} />
          ) : null}
          {skipped ? (
            <p role="status" className="text-sm">
              {skipped}
            </p>
          ) : null}
          <div className="flex items-center gap-3 text-sm">
            <div
              role="progressbar"
              aria-label="Progreso de la traducción"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuetext={`${progress.finished} de ${progress.total} capítulos`}
              className="bg-muted h-1.5 min-w-20 flex-1 overflow-hidden rounded-full"
            >
              <div className="bg-primary h-full" style={{ width: `${progress.percent}%` }} />
            </div>
            <span className="text-muted-foreground tabular-nums">
              {progress.finished} de {progress.total}
            </span>
            {runner.paused ? <span className="text-status-duplicate">En pausa</span> : null}
          </div>
          <p className="text-muted-foreground text-xs tabular-nums">
            Total: {formatTokens(totals.total.inputTokens)} tokens de entrada,{' '}
            {formatTokens(totals.total.outputTokens)} de salida, {costLine(totals.total)}
          </p>
          {modelLine(status.model) ? (
            <p className="text-muted-foreground text-xs">{modelLine(status.model)}</p>
          ) : null}
          {totals.lastChapter ? (
            <p className="text-muted-foreground text-xs tabular-nums">
              Último capítulo: {formatTokens(totals.lastChapter.inputTokens)} tokens de entrada,{' '}
              {formatTokens(totals.lastChapter.outputTokens)} de salida,{' '}
              {costLine(totals.lastChapter)}
            </p>
          ) : null}
        </section>

        {scope.ok ? (
          <ChapterTable
            numbers={scope.numbers}
            chapters={chapters}
            runner={runner}
            selected={previewChapter}
            onSelect={setPreviewChapter}
          />
        ) : (
          <BatchTable
            batches={batches}
            onPick={(id) => {
              setMode('batch');
              setBatchChoice(id);
            }}
          />
        )}
      </div>
      <ChapterPreview
        key={`${previewChapter ?? 'none'}:${previewFile ?? ''}`}
        novelPath={novelPath}
        chapter={previewChapter}
        translated={previewFile !== undefined}
      />
    </div>
  );
}
