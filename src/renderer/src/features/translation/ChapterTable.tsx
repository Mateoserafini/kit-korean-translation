import { useMemo } from 'react';
import type { TranslationChapterInfo, TranslationRunnerState } from '../../../../preload/api';
import { Button } from '@renderer/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@renderer/components/ui/table';
import { cn } from '@renderer/lib/utils';
import {
  chapterState,
  rangeLabel,
  STATE_CLASS,
  stateLabel,
  type BatchSummary,
} from './translation-logic';

const MAX_ROWS = 300;

export function ChapterTable({
  numbers,
  chapters,
  runner,
  selected,
  onSelect,
}: {
  numbers: readonly number[];
  chapters: readonly TranslationChapterInfo[];
  runner: TranslationRunnerState;
  selected: number | null;
  onSelect(chapter: number): void;
}) {
  const byNumber = useMemo(() => new Map(chapters.map((c) => [c.number, c])), [chapters]);
  const shown = numbers.slice(0, MAX_ROWS);

  return (
    <section aria-label="Capítulos del alcance" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Capítulos del alcance</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Capítulo</TableHead>
            <TableHead scope="col">Lote</TableHead>
            <TableHead scope="col">Estado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((n) => {
            const info = byNumber.get(n);
            if (!info) return null;
            const state = chapterState(info, runner);
            return (
              <TableRow key={n} data-state={selected === n ? 'selected' : undefined}>
                <TableCell>
                  {state.kind === 'translated' ? (
                    <button
                      type="button"
                      aria-label={`Ver la traducción del capítulo ${n}`}
                      aria-pressed={selected === n}
                      onClick={() => onSelect(n)}
                      className="text-primary focus-visible:ring-ring rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2"
                    >
                      {n}
                    </button>
                  ) : (
                    n
                  )}
                </TableCell>
                <TableCell>{info.batchId}</TableCell>
                <TableCell className={cn('break-all whitespace-normal', STATE_CLASS[state.kind])}>
                  {stateLabel(state)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {numbers.length > MAX_ROWS ? (
        <p className="text-muted-foreground text-xs">
          Se muestran los primeros {MAX_ROWS} de {numbers.length} capítulos.
        </p>
      ) : null}
    </section>
  );
}

export function BatchTable({
  batches,
  onPick,
}: {
  batches: readonly BatchSummary[];
  onPick(batchId: number): void;
}) {
  return (
    <section aria-label="Lotes" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Lotes</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Lote</TableHead>
            <TableHead scope="col">Capítulos</TableHead>
            <TableHead scope="col">Estado</TableHead>
            <TableHead scope="col">Traducidos</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {batches.map((b) => (
            <TableRow key={b.batchId}>
              <TableCell>{b.batchId}</TableCell>
              <TableCell>{rangeLabel(b.fromChapter, b.toChapter)}</TableCell>
              <TableCell className={b.closed ? 'text-status-match' : 'text-muted-foreground'}>
                {b.closed ? 'Cerrado' : 'Lote abierto'}
              </TableCell>
              <TableCell className="tabular-nums">
                {b.translated} de {b.total}
                {b.closed ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="ml-2"
                    aria-label={`Elegir el lote ${b.batchId}`}
                    onClick={() => onPick(b.batchId)}
                  >
                    Elegir
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
