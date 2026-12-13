import { useCallback, useMemo, useState } from 'react';
import type { BatchSnapshot, EntityRegistry } from '@core/index';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { cn } from '@renderer/lib/utils';
import { BatchDetail } from './BatchDetail';
import {
  buildTimeline,
  countStates,
  currentBatchId,
  STATE_CLASS,
  STATE_LABEL,
  type PlannedBatchRange,
} from './timeline';
import { useLoaded } from './useLoaded';

interface Data {
  plan: PlannedBatchRange[];
  snapshots: BatchSnapshot[];
  registry: EntityRegistry;
  openBatchId: number | null;
  awaitingClose: number | null;
}

export function BatchesScreen() {
  const { novel } = useNovel();
  if (!novel) return null;
  return <BatchesView key={novel.path} novelPath={novel.path} />;
}

function BatchesView({ novelPath }: { novelPath: string }) {
  const load = useCallback(async (): Promise<Data> => {
    const api = window.api;
    const [chapters, snapshots, registry, status] = await Promise.all([
      api.project.listChapters(novelPath),
      api.project.listBatches(novelPath),
      api.project.getEntities(novelPath),
      api.review.status(novelPath),
    ]);
    return {
      plan: chapters.batches.map((b) => ({
        id: b.id,
        fromChapter: b.fromChapter,
        toChapter: b.toChapter,
      })),
      snapshots,
      registry,
      openBatchId: currentBatchId(status.state),
      awaitingClose: status.state?.phase === 'awaiting-close' ? status.state.batchId : null,
    };
  }, [novelPath]);
  const { state, retry } = useLoaded(novelPath, load);
  const [selected, setSelected] = useState<number | null>(null);

  const data = state.status === 'ready' ? state.data : null;
  const items = useMemo(
    () => (data ? buildTimeline(data.plan, data.snapshots, data.openBatchId) : []),
    [data],
  );
  const counts = countStates(items);

  return (
    <>
      <ScreenHeader title="Lotes">
        {data ? (
          <span className="text-muted-foreground text-xs">
            {counts.total} lotes; {counts.closed} cerrados
          </span>
        ) : null}
      </ScreenHeader>
      {state.status === 'loading' ? (
        <p role="status" className="text-muted-foreground p-5 text-sm">
          Cargando lotes…
        </p>
      ) : state.status === 'error' ? (
        <div className="space-y-3 p-5">
          <ErrorNotice title="No se pudieron leer los lotes" message={state.message} />
          <Button variant="outline" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="p-5">
          <p className="text-muted-foreground max-w-prose text-sm">
            La carpeta no tiene capítulos con nombre{' '}
            <code className="font-mono">Chapter - N - ...</code>, así que todavía no hay lotes.
          </p>
        </div>
      ) : (
        <Loaded
          data={state.data}
          items={items}
          selected={selected}
          onSelect={setSelected}
          novelPath={novelPath}
        />
      )}
    </>
  );
}

function Loaded({
  data,
  items,
  selected,
  onSelect,
  novelPath,
}: {
  data: Data;
  items: ReturnType<typeof buildTimeline>;
  selected: number | null;
  onSelect(id: number): void;
  novelPath: string;
}) {
  const batches = items.filter((i) => i.kind === 'batch');
  const fallback =
    batches.find((b) => b.state === 'open') ??
    [...batches].reverse().find((b) => b.state === 'closed') ??
    batches[0];
  const current = batches.find((b) => b.id === selected) ?? fallback;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px]">
      <ol aria-label="Línea de tiempo de lotes" className="overflow-auto p-5">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          if (item.kind === 'gap') {
            return (
              <li
                key={`gap-${item.fromId}`}
                className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3"
              >
                <span aria-hidden="true" className="bg-border mx-auto w-0.5" />
                <p className="text-muted-foreground py-2 text-xs">
                  Lotes {item.fromId} a {item.toId} sin empezar (caps. {item.fromChapter} a{' '}
                  {item.toChapter})
                </p>
              </li>
            );
          }
          const isCurrent = current?.id === item.id;
          return (
            <li key={item.id} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3">
              <div className="flex flex-col">
                <span
                  aria-hidden="true"
                  className={cn(
                    'mx-auto mt-4 size-3 rounded-full border-2 border-current',
                    STATE_CLASS[item.state],
                  )}
                />
                {last ? null : (
                  <span aria-hidden="true" className="bg-border mx-auto w-0.5 flex-1" />
                )}
              </div>
              <button
                type="button"
                aria-current={isCurrent ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
                className={cn(
                  'focus-visible:ring-ring mb-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-2',
                  isCurrent ? 'bg-muted' : 'hover:bg-accent active:bg-accent/70',
                )}
              >
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-sm font-semibold">Lote {item.id}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    caps. {item.fromChapter} a {item.toChapter}
                  </span>
                  <span
                    className={cn(
                      'rounded-full border border-current px-2 text-xs',
                      STATE_CLASS[item.state],
                    )}
                  >
                    {STATE_LABEL[item.state]}
                  </span>
                </span>
                {item.state !== 'pending' ? (
                  <span className="text-muted-foreground block text-xs">
                    {item.entityCount} entidades, {item.newCount} nuevas
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
      {current ? (
        <BatchDetail
          key={current.id}
          novelPath={novelPath}
          batch={current}
          snapshot={data.snapshots.find((s) => s.batchId === current.id)}
          registry={data.registry}
          awaitingClose={data.awaitingClose === current.id}
        />
      ) : null}
    </div>
  );
}
