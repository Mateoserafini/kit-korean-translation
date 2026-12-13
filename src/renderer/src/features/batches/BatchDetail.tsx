import { useState } from 'react';
import { Download } from 'lucide-react';
import { nameForBatch } from '@core/index';
import type { BatchSnapshot, EntityRegistry } from '@core/index';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { Button } from '@renderer/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@renderer/components/ui/table';
import { errorMessage } from '@renderer/lib/errors';
import { cn } from '@renderer/lib/utils';
import { CloseBatchPanel } from './CloseBatchPanel';
import { STATE_CLASS, STATE_LABEL, type TimelineBatch } from './timeline';

export function BatchDetail({
  novelPath,
  batch,
  snapshot,
  registry,
  awaitingClose,
}: {
  novelPath: string;
  batch: TimelineBatch;
  snapshot: BatchSnapshot | undefined;
  registry: EntityRegistry;
  awaitingClose: boolean;
}) {
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function exportAs(format: 'json' | 'md') {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const path = await window.api.export.save(
        novelPath,
        { kind: 'batch', batchId: batch.id },
        format,
      );
      if (path) setSaved(path);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map(registry.entities.map((e) => [e.id, e]));

  return (
    <aside
      aria-label={`Lote ${batch.id}`}
      className="border-border flex flex-col gap-3.5 overflow-auto border-l p-5"
    >
      <h2 className="text-base font-semibold">
        Lote {batch.id}{' '}
        <span className="text-muted-foreground text-xs font-normal tabular-nums">
          caps. {batch.fromChapter} a {batch.toChapter}
        </span>
      </h2>
      <span
        className={cn(
          'w-fit rounded-full border border-current px-2 text-xs',
          STATE_CLASS[batch.state],
        )}
      >
        {STATE_LABEL[batch.state]}
      </span>

      {batch.state === 'pending' || !snapshot ? (
        <p className="text-muted-foreground text-sm">
          {batch.state === 'open'
            ? 'El lote está en curso y todavía no tiene entidades aprobadas.'
            : 'Este lote todavía no empezó.'}
        </p>
      ) : null}

      {awaitingClose ? (
        <CloseBatchPanel
          key={batch.id}
          novelPath={novelPath}
          batchId={batch.id}
          snapshot={snapshot}
          registry={registry}
        />
      ) : snapshot ? (
        <>
          {snapshot.summary ? (
            <p className="text-sm">{snapshot.summary}</p>
          ) : batch.state === 'closed' ? (
            <p className="text-muted-foreground text-sm">Sin resumen.</p>
          ) : null}
          <h3 className="text-sm font-semibold">
            {batch.state === 'closed' ? 'Glosario congelado' : 'Glosario en curso'}
          </h3>
          {snapshot.entries.length === 0 ? (
            <p className="text-muted-foreground text-sm">Todavía no hay entidades en este lote.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hangul</TableHead>
                  <TableHead>Español</TableHead>
                  <TableHead>Rol en el lote</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.entries.map((entry) => {
                  const entity = byId.get(entry.entityId);
                  return (
                    <TableRow key={entry.entityId}>
                      <TableCell className="font-ko">{entity?.hangul ?? '—'}</TableCell>
                      <TableCell>
                        {entity ? (
                          nameForBatch(entity, batch.id)
                        ) : (
                          <span className="text-muted-foreground text-xs" title={entry.entityId}>
                            entidad fusionada
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs whitespace-normal">{entry.role}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Exportar este lote">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void exportAs('json')}
            >
              <Download aria-hidden="true" />
              Exportar JSON
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void exportAs('md')}>
              <Download aria-hidden="true" />
              Exportar Markdown
            </Button>
          </div>
          {saved ? (
            <p role="status" className="text-status-match text-xs break-all">
              Guardado en {saved}
            </p>
          ) : null}
          {error ? <ErrorNotice title="No se pudo exportar" message={error} /> : null}
        </>
      ) : null}
    </aside>
  );
}
