import { useState } from 'react';
import { entityHistory } from '@core/index';
import type { BatchSnapshot, Entity, EntityRegistry, EntityStatus } from '@core/index';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { errorMessage } from '@renderer/lib/errors';
import { cn } from '@renderer/lib/utils';
import { mergeTargets, parseOverride, STATUS_CLASS, STATUS_LABEL, TYPE_LABEL } from './view';

type Mode = 'none' | 'rename' | 'override' | 'merge';

export function EntityDetail({
  novelPath,
  entity,
  registry,
  snapshots,
  batchCount,
  onChanged,
  onSelect,
}: {
  novelPath: string;
  entity: Entity;
  registry: EntityRegistry;
  snapshots: BatchSnapshot[];
  batchCount: number;
  onChanged(): void;
  onSelect(id: string): void;
}) {
  const [mode, setMode] = useState<Mode>('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(entity.nameEs);
  const [batch, setBatch] = useState('');
  const [overrideName, setOverrideName] = useState('');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<Entity | null>(null);
  const history = entityHistory(entity.id, snapshots);

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setMode('none');
      onChanged();
      after?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const api = window.api.entities;
  const setStatus = (status: EntityStatus) =>
    void run(() => api.setStatus(novelPath, entity.id, status));
  const overrideInput = parseOverride(batch, overrideName, batchCount);

  return (
    <aside
      aria-label={entity.nameEs}
      className="border-border flex flex-col gap-3.5 overflow-auto border-l p-5"
    >
      <p className="font-ko text-2xl">{entity.hangul}</p>
      <h2 className="text-base font-semibold">
        {entity.nameEs}{' '}
        {entity.fullNameEs ? (
          <span className="text-muted-foreground text-xs font-normal">{entity.fullNameEs}</span>
        ) : null}
      </h2>
      <p className="flex flex-wrap gap-x-2 text-xs">
        <span className="text-muted-foreground">{TYPE_LABEL[entity.type]}</span>
        <span className={cn('font-medium', STATUS_CLASS[entity.status])}>
          {STATUS_LABEL[entity.status]}
        </span>
      </p>
      <p className="text-muted-foreground text-xs">
        Variantes:{' '}
        <span className="font-ko text-foreground">
          {[entity.hangul, ...entity.hangulVariants].join(', ')}
        </span>
      </p>
      {entity.nameOverrides.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">Nombres por lote</h3>
          <ul className="mt-1 space-y-1 text-xs">
            {entity.nameOverrides.map((o) => (
              <li key={o.fromBatch} className="flex items-center justify-between gap-2">
                <span>
                  Desde el lote {o.fromBatch}: <strong>{o.nameEs}</strong>
                </span>
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  aria-label={`Quitar el nombre desde el lote ${o.fromBatch}`}
                  onClick={() =>
                    void run(() => api.removeOverride(novelPath, entity.id, o.fromBatch))
                  }
                >
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <h3 className="text-sm font-semibold">Historial por lote</h3>
      {history.length === 0 ? (
        <p className="text-muted-foreground text-xs">Todavía no aparece en ningún lote.</p>
      ) : (
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.batchId} className="text-xs">
              <p>
                <strong>Lote {h.batchId}</strong>{' '}
                <span className="text-muted-foreground tabular-nums">
                  caps. {h.fromChapter} a {h.toChapter}
                  {h.status === 'open' ? ', abierto' : ''}
                </span>
                {h.isNew ? <span className="text-status-new ml-1.5">nueva</span> : null}
              </p>
              <p>{h.role || <span className="text-muted-foreground">Sin rol.</span>}</p>
              {h.description ? <p className="text-muted-foreground">{h.description}</p> : null}
            </li>
          ))}
        </ol>
      )}

      {error ? <ErrorNotice title="No se pudo aplicar el cambio" message={error} /> : null}

      {mode === 'none' ? (
        <div className="mt-auto flex flex-wrap gap-2" role="group" aria-label="Acciones">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setName(entity.nameEs);
              setMode('rename');
            }}
          >
            Renombrar
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMode('override')}>
            Cambiar nombre desde un lote
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMode('merge')}>
            Fusionar en otra…
          </Button>
          {entity.status === 'pending' ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setStatus('approved')}
            >
              Aprobar
            </Button>
          ) : null}
          {entity.status === 'locked' ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setStatus('approved')}
            >
              Desbloquear
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setStatus('locked')}>
              Bloquear
            </Button>
          )}
        </div>
      ) : null}

      {mode === 'rename' ? (
        <form
          className="mt-auto flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.rename(novelPath, entity.id, name));
          }}
        >
          <label htmlFor="rename" className="text-xs font-medium">
            Nuevo nombre en español
          </label>
          <Input id="rename" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <p className="text-muted-foreground text-xs">
            El cambio es global: se aplica también a los lotes cerrados, porque el nombre se lee del
            registro y no de la foto del lote (decisión D6). Roles y descripciones no cambian.
          </p>
          <FormButtons busy={busy} disabled={name.trim() === ''} onCancel={() => setMode('none')} />
        </form>
      ) : null}

      {mode === 'override' ? (
        <form
          className="mt-auto flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (overrideInput.ok) {
              void run(() =>
                api.setOverride(
                  novelPath,
                  entity.id,
                  overrideInput.fromBatch,
                  overrideInput.nameEs,
                ),
              );
            }
          }}
        >
          <label htmlFor="override-batch" className="text-xs font-medium">
            Desde el lote (1 a {batchCount})
          </label>
          <Input
            id="override-batch"
            autoFocus
            inputMode="numeric"
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
          />
          <label htmlFor="override-name" className="text-xs font-medium">
            Nombre en español desde ese lote
          </label>
          <Input
            id="override-name"
            value={overrideName}
            onChange={(e) => setOverrideName(e.target.value)}
          />
          <p className="text-muted-foreground text-xs">
            Los lotes anteriores conservan el nombre actual. Útil para títulos o apellidos que
            aparecen más adelante.
          </p>
          {!overrideInput.ok && (batch !== '' || overrideName !== '') ? (
            <p role="status" className="text-destructive text-xs">
              {overrideInput.message}
            </p>
          ) : null}
          <FormButtons busy={busy} disabled={!overrideInput.ok} onCancel={() => setMode('none')} />
        </form>
      ) : null}

      {mode === 'merge' ? (
        <section aria-label="Fusionar" className="mt-auto flex flex-col gap-2">
          {target ? (
            <div role="group" aria-label="Confirmar fusión" className="flex flex-col gap-2">
              <p className="text-status-duplicate text-sm">
                <span className="font-ko">{entity.hangul}</span> ({entity.nameEs}) se fusiona en{' '}
                <span className="font-ko">{target.hangul}</span> ({target.nameEs}) y desaparece del
                registro. Pasa a ser una variante de hangul, se unen los capítulos vistos y el lote
                abierto se reescribe; los lotes cerrados no se tocan. No se puede deshacer.
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.merge(novelPath, target.id, entity.id),
                      () => onSelect(target.id),
                    )
                  }
                >
                  {busy ? 'Fusionando…' : 'Fusionar'}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>
                  Volver
                </Button>
              </div>
            </div>
          ) : (
            <>
              <label htmlFor="merge-search" className="text-xs font-medium">
                Fusionar en…
              </label>
              <Input
                id="merge-search"
                type="search"
                autoFocus
                placeholder="Buscar en hangul o en español"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <MergeResults
                registry={registry}
                dropId={entity.id}
                query={query}
                onPick={setTarget}
              />
              <Button variant="outline" size="sm" className="w-fit" onClick={() => setMode('none')}>
                Cancelar
              </Button>
            </>
          )}
        </section>
      ) : null}
    </aside>
  );
}

function FormButtons({
  busy,
  disabled,
  onCancel,
}: {
  busy: boolean;
  disabled: boolean;
  onCancel(): void;
}) {
  return (
    <div className="flex gap-2">
      <Button type="submit" disabled={busy || disabled}>
        {busy ? 'Guardando…' : 'Guardar'}
      </Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}

const MAX_RESULTS = 8;

function MergeResults({
  registry,
  dropId,
  query,
  onPick,
}: {
  registry: EntityRegistry;
  dropId: string;
  query: string;
  onPick(entity: Entity): void;
}) {
  const all = mergeTargets(registry, dropId, query);
  const shown = all.slice(0, MAX_RESULTS);
  if (all.length === 0) {
    return (
      <p role="status" className="text-muted-foreground text-xs">
        Ninguna entidad coincide.
      </p>
    );
  }
  return (
    <ul aria-label="Resultados" className="border-border max-h-60 overflow-auto rounded-md border">
      {shown.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            onClick={() => onPick(e)}
            className="hover:bg-accent focus-visible:ring-ring flex w-full items-baseline gap-2 px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
          >
            <span className="font-ko">{e.hangul}</span>
            <span>{e.nameEs}</span>
            <span className="text-muted-foreground ml-auto text-xs">{TYPE_LABEL[e.type]}</span>
          </button>
        </li>
      ))}
      {all.length > shown.length ? (
        <li className="text-muted-foreground px-2.5 py-1.5 text-xs">
          y {all.length - shown.length} más: afina la búsqueda
        </li>
      ) : null}
    </ul>
  );
}
