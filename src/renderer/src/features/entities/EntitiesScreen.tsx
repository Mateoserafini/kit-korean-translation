import { useCallback, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { EntityStatus, EntityType } from '@core/index';
import type { BatchSnapshot, EntityRegistry } from '@core/index';
import { useNovel } from '@renderer/app/novel-context';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { ScreenHeader } from '@renderer/components/ScreenHeader';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@renderer/components/ui/table';
import { useLoaded } from '@renderer/features/batches/useLoaded';
import { cn } from '@renderer/lib/utils';
import { EntityDetail } from './EntityDetail';
import {
  countPending,
  filterEntities,
  moveSelection,
  NO_FILTERS,
  STATUS_CLASS,
  STATUS_LABEL,
  TYPE_LABEL,
  type EntityFilters,
} from './view';

interface Data {
  registry: EntityRegistry;
  snapshots: BatchSnapshot[];
  batchCount: number;
}

const selectClass =
  'border-input bg-background focus-visible:ring-ring h-9 rounded-md border px-2 text-sm outline-none focus-visible:ring-2';

export function EntitiesScreen() {
  const { novel } = useNovel();
  if (!novel) return null;
  return <EntitiesView key={novel.path} novelPath={novel.path} />;
}

function EntitiesView({ novelPath }: { novelPath: string }) {
  const load = useCallback(async (): Promise<Data> => {
    const [registry, snapshots, plan] = await Promise.all([
      window.api.project.getEntities(novelPath),
      window.api.project.listBatches(novelPath),
      window.api.project.listChapters(novelPath),
    ]);
    return { registry, snapshots, batchCount: plan.batches.length };
  }, [novelPath]);
  const { state, reload, retry } = useLoaded(novelPath, load);
  const [filters, setFilters] = useState<EntityFilters>(NO_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLTableRowElement>());

  const data = state.status === 'ready' ? state.data : null;
  const visible = useMemo(
    () => (data ? filterEntities(data.registry, filters) : []),
    [data, filters],
  );
  const selected = data?.registry.entities.find((e) => e.id === selectedId) ?? null;
  const rovingId = visible.find((e) => e.id === selectedId)?.id ?? visible[0]?.id;

  function onNavigate(event: KeyboardEvent<HTMLTableSectionElement>) {
    const index = visible.findIndex((e) => e.id === selectedId);
    const next = moveSelection(index, event.key, visible.length);
    if (next === index || next < 0) return;
    event.preventDefault();
    const id = visible[next]!.id;
    setSelectedId(id);
    rows.current.get(id)?.focus();
  }

  return (
    <>
      <ScreenHeader title="Entidades">
        {data ? (
          <span className="text-muted-foreground text-xs">
            {data.registry.entities.length} entidades; {countPending(data.registry)} pendientes
          </span>
        ) : null}
      </ScreenHeader>
      <div className="border-border flex flex-wrap gap-2 border-b px-5 py-3">
        <label htmlFor="entity-search" className="sr-only">
          Buscar en hangul o en español
        </label>
        <Input
          id="entity-search"
          type="search"
          className="max-w-[420px]"
          placeholder="Buscar en hangul o en español"
          value={filters.query}
          onChange={(e) => setFilters({ ...filters, query: e.target.value })}
        />
        <select
          aria-label="Tipo"
          className={selectClass}
          value={filters.type}
          onChange={(e) =>
            setFilters({ ...filters, type: e.target.value as EntityFilters['type'] })
          }
        >
          <option value="all">Todos los tipos</option>
          {EntityType.options.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select
          aria-label="Estado"
          className={selectClass}
          value={filters.status}
          onChange={(e) =>
            setFilters({ ...filters, status: e.target.value as EntityFilters['status'] })
          }
        >
          <option value="all">Todos los estados</option>
          {EntityStatus.options.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      {state.status === 'loading' ? (
        <p role="status" className="text-muted-foreground p-5 text-sm">
          Cargando entidades…
        </p>
      ) : state.status === 'error' ? (
        <div className="space-y-3 p-5">
          <ErrorNotice title="No se pudieron leer las entidades" message={state.message} />
          <Button variant="outline" size="sm" onClick={retry}>
            Reintentar
          </Button>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px]">
          <div className="overflow-auto">
            {state.data.registry.entities.length === 0 ? (
              <p className="text-muted-foreground max-w-prose p-5 text-sm">
                Todavía no hay entidades. Aparecen al aprobar candidatos en el Bucle.
              </p>
            ) : visible.length === 0 ? (
              <p role="status" className="text-muted-foreground p-5 text-sm">
                Ninguna entidad coincide con la búsqueda y los filtros.
              </p>
            ) : (
              <Table role="grid" aria-label="Entidades">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Hangul</TableHead>
                    <TableHead scope="col">Español</TableHead>
                    <TableHead scope="col">Tipo</TableHead>
                    <TableHead scope="col">Estado</TableHead>
                    <TableHead scope="col">Primer cap.</TableHead>
                    <TableHead scope="col">Capítulos</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody onKeyDown={onNavigate}>
                  {visible.map((e) => (
                    <TableRow
                      key={e.id}
                      ref={(el) => {
                        if (el) rows.current.set(e.id, el);
                        else rows.current.delete(e.id);
                      }}
                      tabIndex={e.id === rovingId ? 0 : -1}
                      aria-selected={e.id === selectedId}
                      data-state={e.id === selectedId ? 'selected' : undefined}
                      onClick={() => setSelectedId(e.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedId(e.id);
                        }
                      }}
                      className="focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset"
                    >
                      <TableCell className="font-ko">{e.hangul}</TableCell>
                      <TableCell>
                        {e.nameEs}
                        {e.fullNameEs ? (
                          <span className="text-muted-foreground ml-1.5 text-xs">
                            {e.fullNameEs}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">{TYPE_LABEL[e.type]}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'rounded-full border border-current px-2 text-xs',
                            STATUS_CLASS[e.status],
                          )}
                        >
                          {STATUS_LABEL[e.status]}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{e.firstSeenChapter}</TableCell>
                      <TableCell className="font-mono text-xs">{e.chaptersSeen.length}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
          {selected ? (
            <EntityDetail
              key={selected.id}
              novelPath={novelPath}
              entity={selected}
              registry={state.data.registry}
              snapshots={state.data.snapshots}
              batchCount={state.data.batchCount}
              onChanged={reload}
              onSelect={setSelectedId}
            />
          ) : (
            <aside
              aria-label="Detalle"
              className="border-border text-muted-foreground border-l p-5 text-sm"
            >
              Elige una entidad para ver sus variantes y su historial por lote.
            </aside>
          )}
        </div>
      )}
    </>
  );
}
