import { useCallback, useEffect, useRef, useState } from 'react';
import type { Entity } from '@core/index';
import type { ReviewStatus } from '../../../../preload/api';
import { useNovel } from '@renderer/app/novel-context';
import type { ScreenId } from '@renderer/app/navigation';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { errorMessage } from '@renderer/lib/errors';
import {
  batchProgressPercent,
  buildEdits,
  chunkSummary,
  costLine,
  draftFromCandidate,
  formatTokens,
  isEditableTarget,
  modelLine,
  moveSelection,
  reconcileSelection,
  reviewedSummary,
  shortcutFor,
  type Draft,
} from './bucle-logic';
import { CandidateList, Editor, ExistingPanel, optionDomId } from './BuclePanes';

interface BucleScreenProps {
  /** Shell navigation; the screens that link elsewhere (Ajustes, Lotes) need it. */
  onNavigate?: (screen: ScreenId) => void;
}

/** Review loop screen. Remounts per novel so state never leaks between novels. */
export function BucleScreen({ onNavigate }: BucleScreenProps) {
  const { novel } = useNovel();
  if (!novel) return null;
  return <BucleLoop key={novel.path} novelPath={novel.path} onNavigate={onNavigate} />;
}

function BucleLoop({ novelPath, onNavigate }: BucleScreenProps & { novelPath: string }) {
  const [status, setStatus] = useState<ReviewStatus | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftState, setDraftState] = useState<{ id: string; draft: Draft } | null>(null);
  const [mergeFor, setMergeFor] = useState<string | null>(null);
  const [entities, setEntities] = useState<Entity[] | null>(null);
  const [entitiesError, setEntitiesError] = useState<string | null>(null);

  const previousIds = useRef<string[]>([]);
  const pendingRef = useRef(false);
  const focusAfterUpdate = useRef(false);
  const nameRef = useRef<HTMLInputElement | null>(null);

  const applyStatus = useCallback((next: ReviewStatus) => {
    const ids = next.state?.candidates.map((c) => c.id) ?? [];
    const before = previousIds.current;
    previousIds.current = ids;
    setStatus(next);
    setSelectedId((current) => reconcileSelection(before, ids, current));
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([window.api.review.status(novelPath), window.api.gemini.hasKey()])
      .then(([initial, key]) => {
        if (cancelled) return;
        setLoadError(null);
        setHasKey(key);
        applyStatus(initial);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, reloadKey, applyStatus]);

  useEffect(
    () =>
      window.api.review.onUpdated((update) => {
        if (update.novelDir === novelPath) applyStatus(update.status);
      }),
    [novelPath, applyStatus],
  );

  const state = status?.state ?? null;
  const phase = state?.phase ?? 'idle';
  const candidates = state?.candidates ?? [];
  const selected = candidates.find((c) => c.id === selectedId) ?? null;
  const draft = selected
    ? draftState?.id === selected.id
      ? draftState.draft
      : draftFromCandidate(selected)
    : null;
  const matched = selected?.matchedEntityId
    ? entities?.find((e) => e.id === selected.matchedEntityId)
    : undefined;
  const mergeOpen = selected !== null && mergeFor === selected.id;

  // The registry feeds the existing-entity pane and the merge picker; it changes after each resolved candidate.
  const registryKey =
    phase === 'reviewing' && state
      ? `${state.batchId}:${state.chunkId}:${state.reviewedCount}`
      : null;
  useEffect(() => {
    if (registryKey === null) return;
    let cancelled = false;
    window.api.project
      .getEntities(novelPath)
      .then((registry) => {
        if (cancelled) return;
        setEntities(registry.entities);
        setEntitiesError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setEntitiesError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [novelPath, registryKey]);

  // After approve / merge / discard the focus follows the selection to the next candidate.
  useEffect(() => {
    if (!focusAfterUpdate.current) return;
    focusAfterUpdate.current = false;
    document.getElementById(selectedId ? optionDomId(selectedId) : 'bucle-next-chunk')?.focus();
  }, [status, selectedId]);

  const run = useCallback(
    async (action: () => Promise<ReviewStatus>, moveFocus = false) => {
      if (pendingRef.current) return;
      pendingRef.current = true;
      setPending(true);
      setActionError(null);
      try {
        const next = await action();
        if (moveFocus) focusAfterUpdate.current = true;
        applyStatus(next);
      } catch (error) {
        setActionError(errorMessage(error));
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [applyStatus],
  );

  const approve = () => {
    if (!selected || !draft) return;
    void run(
      () => window.api.review.approve(novelPath, selected.id, buildEdits(selected, draft)),
      true,
    );
  };
  const discard = () => {
    if (selected) void run(() => window.api.review.discard(novelPath, selected.id), true);
  };
  const mergeInto = (entityId: string) => {
    if (!selected) return;
    setMergeFor(null);
    void run(() => window.api.review.merge(novelPath, selected.id, entityId), true);
  };
  const merge = () => {
    if (!selected) return;
    if (matched) mergeInto(matched.id);
    else setMergeFor(selected.id);
  };
  const edit = () => nameRef.current?.focus();
  const next = () => {
    if (candidates.length > 0) {
      setSelectedId(
        moveSelection(
          candidates.map((c) => c.id),
          selectedId,
          1,
        ),
      );
    } else {
      void run(() => window.api.review.next(novelPath), false);
    }
  };
  const selectBy = (delta: number) =>
    setSelectedId(
      moveSelection(
        candidates.map((c) => c.id),
        selectedId,
        delta,
      ),
    );

  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyHandler.current = (event) => {
      if (phase !== 'reviewing') return;
      if (event.key === 'Escape' && mergeOpen) {
        setMergeFor(null);
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const editable = isEditableTarget(target?.tagName, target?.isContentEditable ?? false);
      const action = shortcutFor({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        editable,
      });
      if (!action) return;
      if (action === 'leave-field') {
        target?.blur();
        return;
      }
      if (mergeOpen) return;
      const navigation = action === 'select-next' || action === 'select-previous';
      event.preventDefault();
      if (event.repeat && !navigation) return;
      switch (action) {
        case 'approve':
          return approve();
        case 'edit':
          return edit();
        case 'merge':
          return merge();
        case 'discard':
          return discard();
        case 'next':
          return next();
        case 'select-next':
          return selectBy(1);
        case 'select-previous':
          return selectBy(-1);
      }
    };
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const start = () => void run(() => window.api.review.start(novelPath));
  const retry = () => void run(() => window.api.review.retry(novelPath));
  const togglePause = () =>
    void run(() =>
      status?.paused ? window.api.review.start(novelPath) : window.api.review.pause(novelPath),
    );

  let body;
  if (loadError) {
    body = (
      <Centered>
        <ErrorNotice title="No se pudo leer el estado del bucle" message={loadError} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setLoadError(null);
            setReloadKey((k) => k + 1);
          }}
        >
          Reintentar
        </Button>
      </Centered>
    );
  } else if (!status) {
    body = (
      <Centered>
        <p role="status" className="text-muted-foreground text-sm">
          Cargando el bucle…
        </p>
      </Centered>
    );
  } else if (phase === 'idle') {
    body = (
      <Centered>
        <p>Todavía no se extrajo ningún tramo de esta novela.</p>
        {hasKey === false ? (
          <>
            <p className="text-muted-foreground text-sm">
              Falta la API key de Gemini. Guardala en Ajustes para poder comenzar.
            </p>
            {onNavigate ? (
              <Button variant="outline" onClick={() => onNavigate('settings')}>
                Ir a Ajustes
              </Button>
            ) : null}
          </>
        ) : null}
        <Button onClick={start} disabled={pending || hasKey !== true}>
          Comenzar
        </Button>
      </Centered>
    );
  } else if (phase === 'extracting') {
    body = (
      <Centered>
        <p role="status">
          {status.paused
            ? 'En pausa. Reanudá para extraer el tramo.'
            : `Extrayendo el tramo${status.chunk ? ` (caps. ${status.chunk.fromChapter} a ${status.chunk.toChapter})` : ''}…`}
        </p>
      </Centered>
    );
  } else if (phase === 'error') {
    body = (
      <Centered>
        <ErrorNotice title="Falló la extracción" message={state?.error ?? 'Error sin detalle.'} />
        <Button onClick={retry} disabled={pending}>
          Reintentar
        </Button>
      </Centered>
    );
  } else if (phase === 'awaiting-close') {
    body = (
      <Centered>
        <p>Terminaste el último tramo del lote. Cerralo para congelar el glosario.</p>
        {onNavigate ? <Button onClick={() => onNavigate('batches')}>Ir a Lotes</Button> : null}
      </Centered>
    );
  } else if (phase === 'done') {
    body = (
      <Centered>
        <p>Todos los lotes de esta novela están cerrados.</p>
      </Centered>
    );
  } else {
    body = (
      <div className="grid min-h-0 flex-1 grid-cols-[360px_minmax(0,1fr)_320px] [&>*]:border-border [&>*:not(:last-child)]:border-r">
        <CandidateList
          candidates={candidates}
          selectedId={selectedId}
          onSelect={setSelectedId}
          chapters={
            status.chunk ? `caps. ${status.chunk.fromChapter} a ${status.chunk.toChapter}` : ''
          }
        />
        {selected && draft ? (
          <Editor
            key={selected.id}
            candidate={selected}
            draft={draft}
            onDraft={(value) => setDraftState({ id: selected.id, draft: value })}
            nameRef={nameRef}
            pending={pending}
            matched={matched}
            mergeOpen={mergeOpen}
            entities={entities}
            entitiesError={entitiesError}
            onApprove={approve}
            onEdit={edit}
            onMerge={merge}
            onMergeInto={mergeInto}
            onCloseMerge={() => setMergeFor(null)}
            onDiscard={discard}
            onNext={next}
          />
        ) : (
          <section aria-label="Editor" className="flex flex-col items-start gap-3 p-4">
            <p>Revisaste todos los candidatos de este tramo.</p>
            <Button id="bucle-next-chunk" onClick={next} disabled={pending}>
              Siguiente tramo
            </Button>
          </section>
        )}
        <ExistingPanel
          candidate={selected}
          matched={matched}
          entitiesLoaded={entities !== null || entitiesError !== null}
        />
      </div>
    );
  }

  return (
    <>
      <ScreenHeader title="Bucle de revisión" />
      {actionError ? (
        <div className="px-5 pt-3">
          <ErrorNotice title="No se pudo completar la acción" message={actionError} />
        </div>
      ) : null}
      {body}
      {status && state && (phase === 'reviewing' || phase === 'extracting') ? (
        <Footer status={status} pending={pending} onTogglePause={togglePause} />
      ) : null}
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-start gap-3 p-5">{children}</div>;
}

function Footer({
  status,
  pending,
  onTogglePause,
}: {
  status: ReviewStatus;
  pending: boolean;
  onTogglePause(): void;
}) {
  const { chunk, total } = status.totals;
  const percent = batchProgressPercent(status);
  const reviewing = status.state?.phase === 'reviewing';
  return (
    <footer className="border-border flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-5 py-2.5 text-xs">
      <span>{chunkSummary(status)}</span>
      {reviewing ? <span className="text-muted-foreground">{reviewedSummary(status)}</span> : null}
      <span className="tabular-nums">
        Tramo: {formatTokens(chunk.inputTokens)} tokens de entrada,{' '}
        {formatTokens(chunk.outputTokens)} de salida, {costLine(chunk)}
      </span>
      <span className="tabular-nums">
        Total: {formatTokens(total.inputTokens)} tokens de entrada,{' '}
        {formatTokens(total.outputTokens)} de salida, {costLine(total)}
      </span>
      {modelLine(status.model) ? (
        <span className="text-muted-foreground">{modelLine(status.model)}</span>
      ) : null}
      {status.preExtracting ? (
        <span className="text-muted-foreground">Pre-extrayendo…</span>
      ) : status.state?.preExtracted ? (
        <span className="text-status-match">Tramo siguiente pre-extraído</span>
      ) : null}
      <div
        role="progressbar"
        aria-label="Progreso del lote"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="bg-muted h-1 min-w-20 flex-1 overflow-hidden rounded-full"
      >
        <div className="bg-primary h-full" style={{ width: `${percent}%` }} />
      </div>
      {status.paused ? <span className="text-status-duplicate">En pausa</span> : null}
      <Button variant="outline" size="sm" onClick={onTogglePause} disabled={pending}>
        {status.paused ? 'Reanudar' : 'Pausar'}
      </Button>
    </footer>
  );
}
