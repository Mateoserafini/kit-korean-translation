import { useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Candidate, Classification, Entity, EntityType, TranslationType } from '@core/index';
import { Badge } from '@renderer/components/ui/badge';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { cn } from '@renderer/lib/utils';
import {
  classificationLabel,
  entityStatusLabel,
  searchEntities,
  translationTypeLabel,
  typeLabel,
  type Draft,
} from './bucle-logic';

/** Korean text uses the design system's hangul stack (design/system.md). */
export const KO = 'font-ko';

const CLASSIFICATION_COLOR: Record<Classification, string> = {
  new: 'text-status-new',
  match: 'text-status-match',
  'possible-duplicate': 'text-status-duplicate',
};

const ENTITY_TYPES: readonly EntityType[] = ['character', 'skill', 'place', 'term'];
const TRANSLATION_TYPES: readonly TranslationType[] = ['english', 'spanish'];

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-current/30 px-1.5 font-mono text-[11px] opacity-70">
      {children}
    </kbd>
  );
}

export const optionDomId = (candidateId: string): string => `bucle-option-${candidateId}`;

export function CandidateList({
  candidates,
  selectedId,
  onSelect,
  chapters,
}: {
  candidates: readonly Candidate[];
  selectedId: string | null;
  onSelect(id: string): void;
  chapters: string;
}) {
  return (
    <section aria-label="Candidatos del tramo" className="flex flex-col gap-3 overflow-auto p-4">
      <h2 className="text-base font-semibold">
        Candidatos <span className="text-muted-foreground text-xs font-normal">{chapters}</span>
      </h2>
      {candidates.length === 0 ? (
        <p className="text-muted-foreground text-sm">No quedan candidatos en este tramo.</p>
      ) : (
        <div role="listbox" aria-label="Candidatos" className="flex flex-col gap-1">
          {candidates.map((candidate) => {
            const selected = candidate.id === selectedId;
            const quote = candidate.quotes[0];
            return (
              <button
                key={candidate.id}
                id={optionDomId(candidate.id)}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => onSelect(candidate.id)}
                className={cn(
                  'hover:bg-accent focus-visible:ring-ring grid w-full gap-1 rounded-lg border border-transparent px-3 py-2.5 text-left outline-none focus-visible:ring-2',
                  selected && 'bg-muted border-input',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className={cn(KO, 'text-base')}>{candidate.hangul}</span>
                  <Badge
                    variant="outline"
                    className={cn('border-current', CLASSIFICATION_COLOR[candidate.classification])}
                  >
                    {classificationLabel(candidate.classification)}
                  </Badge>
                </span>
                <span className="text-xs">
                  {candidate.nameEs}{' '}
                  <span className="text-muted-foreground">{typeLabel(candidate.type)}</span>
                </span>
                {quote ? (
                  <span className={cn(KO, 'text-muted-foreground text-xs')}>
                    “{quote.text}” <span className="tabular-nums">cap. {quote.chapter}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}

const CONTROL =
  'border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-1.5 text-sm outline-none focus-visible:ring-[3px]';

export interface EditorProps {
  candidate: Candidate;
  draft: Draft;
  onDraft(draft: Draft): void;
  nameRef: RefObject<HTMLInputElement | null>;
  pending: boolean;
  /** Existing entity the candidate matched; its name labels the merge button. */
  matched: Entity | undefined;
  mergeOpen: boolean;
  entities: readonly Entity[] | null;
  entitiesError: string | null;
  onApprove(): void;
  onEdit(): void;
  onMerge(): void;
  onMergeInto(entityId: string): void;
  onCloseMerge(): void;
  onDiscard(): void;
  onNext(): void;
}

export function Editor({
  candidate,
  draft,
  onDraft,
  nameRef,
  pending,
  matched,
  mergeOpen,
  entities,
  entitiesError,
  onApprove,
  onEdit,
  onMerge,
  onMergeInto,
  onCloseMerge,
  onDiscard,
  onNext,
}: EditorProps) {
  const set = <K extends keyof Draft>(field: K, value: Draft[K]) =>
    onDraft({ ...draft, [field]: value });
  return (
    <section aria-label="Editor" className="flex flex-col gap-3 overflow-auto p-4">
      <h2 className="text-base font-semibold">Editar candidato</h2>
      <p className={cn(KO, 'text-[28px] leading-tight')}>{candidate.hangul}</p>
      <ul className="flex flex-col gap-1">
        {candidate.quotes.map((quote, index) => (
          <li key={index} className={cn(KO, 'text-muted-foreground text-sm')}>
            “{quote.text}” <span className="text-xs tabular-nums">cap. {quote.chapter}</span>
          </li>
        ))}
      </ul>
      <Field id="bucle-name" label="Nombre en español">
        <Input
          id="bucle-name"
          ref={nameRef}
          value={draft.nameEs}
          onChange={(e) => set('nameEs', e.target.value)}
        />
      </Field>
      <Field id="bucle-full" label="Nombre completo">
        <Input
          id="bucle-full"
          value={draft.fullNameEs}
          onChange={(e) => set('fullNameEs', e.target.value)}
        />
      </Field>
      <Field id="bucle-type" label="Tipo">
        <select
          id="bucle-type"
          className={CONTROL}
          value={draft.type}
          onChange={(e) => set('type', e.target.value as EntityType)}
        >
          {ENTITY_TYPES.map((type) => (
            <option key={type} value={type} className="bg-popover">
              {typeLabel(type)}
            </option>
          ))}
        </select>
      </Field>
      {draft.type === 'skill' ? (
        <Field id="bucle-translation" label="Tipo de traducción">
          <select
            id="bucle-translation"
            className={CONTROL}
            value={draft.translationType}
            onChange={(e) => set('translationType', e.target.value as TranslationType)}
          >
            {TRANSLATION_TYPES.map((type) => (
              <option key={type} value={type} className="bg-popover">
                {translationTypeLabel(type)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field id="bucle-role" label="Rol en este lote">
        <textarea
          id="bucle-role"
          rows={3}
          className={CONTROL}
          value={draft.role}
          onChange={(e) => set('role', e.target.value)}
        />
      </Field>
      <Field id="bucle-description" label="Descripción">
        <textarea
          id="bucle-description"
          rows={3}
          className={CONTROL}
          value={draft.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </Field>
      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <Button onClick={onApprove} disabled={pending}>
          Aprobar <Kbd>A</Kbd>
        </Button>
        <Button variant="secondary" onClick={onEdit} disabled={pending}>
          Editar <Kbd>E</Kbd>
        </Button>
        <Button variant="secondary" onClick={onMerge} disabled={pending}>
          {matched ? `Fusionar con ${matched.nameEs}` : 'Fusionar…'} <Kbd>M</Kbd>
        </Button>
        <Button
          variant="outline"
          className="text-destructive"
          onClick={onDiscard}
          disabled={pending}
        >
          Descartar <Kbd>D</Kbd>
        </Button>
        <Button variant="secondary" onClick={onNext} disabled={pending}>
          Siguiente{' '}
          <Kbd>
            <ArrowRight aria-hidden="true" className="size-3" />
          </Kbd>
        </Button>
      </div>
      {mergeOpen ? (
        <MergePicker
          entities={entities}
          error={entitiesError}
          pending={pending}
          onPick={onMergeInto}
          onClose={onCloseMerge}
        />
      ) : null}
    </section>
  );
}

function MergePicker({
  entities,
  error,
  pending,
  onPick,
  onClose,
}: {
  entities: readonly Entity[] | null;
  error: string | null;
  pending: boolean;
  onPick(entityId: string): void;
  onClose(): void;
}) {
  const [query, setQuery] = useState('');
  const results = entities ? searchEntities(entities, query) : [];
  return (
    <div
      role="group"
      aria-label="Fusionar con una entidad"
      className="border-input flex flex-col gap-2 rounded-lg border p-3"
    >
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por hangul o nombre"
          aria-label="Buscar entidad"
        />
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancelar
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          No se pudieron leer las entidades: {error}
        </p>
      ) : entities === null ? (
        <p role="status" className="text-muted-foreground text-xs">
          Cargando entidades…
        </p>
      ) : results.length === 0 ? (
        <p className="text-muted-foreground text-xs">Ninguna entidad coincide.</p>
      ) : (
        <ul className="flex max-h-48 flex-col overflow-auto">
          {results.map((entity) => (
            <li key={entity.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => onPick(entity.id)}
                className="hover:bg-accent focus-visible:ring-ring flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2 disabled:opacity-50"
              >
                <span className={KO}>{entity.hangul}</span>
                <span>{entity.nameEs}</span>
                <span className="text-muted-foreground text-xs">{typeLabel(entity.type)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ExistingPanel({
  candidate,
  matched,
  entitiesLoaded,
}: {
  candidate: Candidate | null;
  matched: Entity | undefined;
  entitiesLoaded: boolean;
}) {
  const hasMatchClass =
    candidate?.classification === 'match' || candidate?.classification === 'possible-duplicate';
  const label = candidate?.classification === 'match' ? 'Coincidencia' : 'Posible duplicado';
  return (
    <aside
      aria-label={hasMatchClass ? label : 'Entidad existente'}
      className="bg-card flex flex-col gap-3 overflow-auto p-4"
    >
      {!candidate ? null : hasMatchClass && matched ? (
        <>
          <p className="text-muted-foreground text-xs">
            {candidate.classification === 'match'
              ? 'Entidad que coincide'
              : 'Existente que se parece'}
          </p>
          <p className={cn(KO, 'text-xl')}>{matched.hangul}</p>
          <p>
            {matched.nameEs}
            {matched.fullNameEs ? (
              <span className="text-muted-foreground"> {matched.fullNameEs}</span>
            ) : null}
          </p>
          <p className="text-muted-foreground text-xs">
            {typeLabel(matched.type)}, {entityStatusLabel(matched.status)}, visto en{' '}
            {matched.chaptersSeen.length} capítulos desde el {matched.firstSeenChapter}
          </p>
          {matched.hangulVariants.length > 0 ? (
            <p className={cn(KO, 'text-muted-foreground text-xs')}>
              Variantes: {matched.hangulVariants.join(', ')}
            </p>
          ) : null}
        </>
      ) : hasMatchClass ? (
        <p className="text-muted-foreground text-sm">
          {entitiesLoaded
            ? 'No se encontró la entidad existente en el glosario.'
            : 'Cargando la entidad existente…'}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">
          Sin coincidencias en el glosario. Al aprobar se crea una entidad nueva.
        </p>
      )}
    </aside>
  );
}
