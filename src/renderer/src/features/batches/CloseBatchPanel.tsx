import { useState } from 'react';
import { nameForBatch } from '@core/index';
import type { BatchSnapshot, EntityRegistry } from '@core/index';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { errorMessage } from '@renderer/lib/errors';
import { canConfirmClose, draftRoles, toCloseInput, updateRole } from './close';

/** "Cerrar lote" (spec §4): draft the summary, review the roles, then confirm and freeze. */
export function CloseBatchPanel({
  novelPath,
  batchId,
  snapshot,
  registry,
}: {
  novelPath: string;
  batchId: number;
  snapshot: BatchSnapshot | undefined;
  registry: EntityRegistry;
}) {
  const [summary, setSummary] = useState(snapshot?.summary ?? '');
  const [roles, setRoles] = useState(() => (snapshot ? draftRoles(snapshot) : []));
  const [drafting, setDrafting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(registry.entities.map((e) => [e.id, e]));

  async function draft() {
    setDrafting(true);
    setError(null);
    try {
      setSummary(await window.api.review.summaryDraft(novelPath));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDrafting(false);
    }
  }

  async function close() {
    setClosing(true);
    setError(null);
    try {
      await window.api.review.closeBatch(novelPath, toCloseInput(summary, roles));
      // the engine pushes review:updated; the screen reloads and this panel unmounts
    } catch (e) {
      setError(errorMessage(e));
      setConfirming(false);
    } finally {
      setClosing(false);
    }
  }

  return (
    <section aria-label="Cerrar lote" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Cerrar lote {batchId}</h3>
      <p className="text-muted-foreground text-xs">
        Terminaste el último tramo. Revisa el resumen y los roles; al confirmar, el lote queda
        congelado.
      </p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="close-summary" className="text-muted-foreground text-xs">
          Resumen del lote (sin adelantar lo que pasa después)
        </label>
        <textarea
          id="close-summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={5}
          disabled={closing}
          className="border-input focus-visible:ring-ring w-full resize-y rounded-md border bg-transparent p-2 text-sm outline-none focus-visible:ring-2"
        />
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={drafting || closing}
          onClick={() => void draft()}
        >
          {drafting ? 'Generando…' : 'Generar resumen'}
        </Button>
      </div>

      <h4 className="text-sm font-semibold">Roles y descripciones</h4>
      {roles.length === 0 ? (
        <p className="text-muted-foreground text-xs">No hay entidades en este lote.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {roles.map((r) => {
            const entity = byId.get(r.entityId);
            return (
              <li key={r.entityId} className="border-border flex flex-col gap-1.5 border-b pb-3">
                <p className="text-sm">
                  <span className="font-ko">{entity?.hangul ?? r.entityId}</span>{' '}
                  <span className="text-muted-foreground">
                    {entity ? nameForBatch(entity, batchId) : ''}
                  </span>
                </p>
                <Input
                  aria-label={`Rol de ${entity?.nameEs ?? r.entityId}`}
                  value={r.role}
                  disabled={closing}
                  onChange={(e) =>
                    setRoles((rs) => updateRole(rs, r.entityId, { role: e.target.value }))
                  }
                />
                <Input
                  aria-label={`Descripción de ${entity?.nameEs ?? r.entityId}`}
                  value={r.description}
                  disabled={closing}
                  onChange={(e) =>
                    setRoles((rs) => updateRole(rs, r.entityId, { description: e.target.value }))
                  }
                />
              </li>
            );
          })}
        </ul>
      )}

      {error ? <ErrorNotice title="No se pudo completar" message={error} /> : null}

      {confirming ? (
        <div role="group" aria-label="Confirmar cierre" className="flex flex-col gap-2">
          <p className="text-status-duplicate text-sm">
            Esto no se puede deshacer: el resumen, los roles y las descripciones del lote {batchId}{' '}
            quedan congelados. Solo el nombre en español podrá cambiar.
          </p>
          <div className="flex gap-2">
            <Button disabled={closing} onClick={() => void close()}>
              {closing ? 'Congelando…' : `Sí, congelar el lote ${batchId}`}
            </Button>
            <Button variant="outline" disabled={closing} onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button
          className="w-fit"
          disabled={!canConfirmClose(summary) || drafting}
          onClick={() => setConfirming(true)}
        >
          Confirmar y congelar
        </Button>
      )}
      {!canConfirmClose(summary) ? (
        <p className="text-muted-foreground text-xs">Escribe o genera el resumen para continuar.</p>
      ) : null}
    </section>
  );
}
