import { useId, useState } from 'react';
import type { AvailableModel, ModelTask, ProjectConfig, ThinkingLevel } from '@core/index';
import { ErrorNotice } from '@renderer/components/ErrorNotice';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { errorMessage } from '@renderer/lib/errors';
import {
  MODEL_OTHER,
  accountModelsError,
  effectiveText,
  fallbackChoices,
  formStateFor,
  levelChoices,
  levelFor,
  modelChoices,
  recommendedState,
  validateTaskForm,
  withTaskModel,
  type TaskFormState,
} from './models-logic';

function Select(props: React.ComponentProps<'select'>) {
  return (
    <Select
      className="border-input bg-background focus-visible:ring-ring h-9 w-full rounded-md border px-2 text-sm outline-none focus-visible:ring-2"
      {...props}
    />
  );
}

const TASKS: { task: ModelTask; title: string }[] = [
  { task: 'extraction', title: 'Extracción (y resumen de lote)' },
  { task: 'translation', title: 'Traducción' },
];

export function ModelsSection({
  novelPath,
  config,
  onSaved,
}: {
  novelPath: string;
  config: ProjectConfig;
  onSaved(config: ProjectConfig): void;
}) {
  const [account, setAccount] = useState<AvailableModel[] | null>(null);
  const [listing, setListing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  async function listAccountModels() {
    setListing(true);
    setListError(null);
    try {
      const result = await window.api.gemini.listModels();
      const error = accountModelsError(result);
      if (error !== null) setListError(error);
      else if (result.ok) setAccount(result.models);
    } catch (e) {
      setListError(errorMessage(e));
    } finally {
      setListing(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">Modelos</h3>
      <p className="text-muted-foreground text-xs">
        Recomendado: Helium para extraer y para traducir, con Hydrogen como respaldo. Para traducir
        barato conviene probar Flash-Lite. Carbon y Neon cuestan mucho más y son para razonamiento
        pesado.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={listing}
          onClick={() => void listAccountModels()}
        >
          Ver modelos de mi cuenta
        </Button>
        {account ? (
          <span role="status" className="text-status-match text-xs">
            {account.length} modelos de tu cuenta en las listas
          </span>
        ) : null}
      </div>
      {listError ? (
        <ErrorNotice title="No se pudo leer la lista de modelos" message={listError} />
      ) : null}
      {TASKS.map(({ task, title }) => (
        <TaskModelBlock
          key={task}
          task={task}
          title={title}
          novelPath={novelPath}
          config={config}
          account={account}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}

function TaskModelBlock({
  task,
  title,
  novelPath,
  config,
  account,
  onSaved,
}: {
  task: ModelTask;
  title: string;
  novelPath: string;
  config: ProjectConfig;
  account: AvailableModel[] | null;
  onSaved(config: ProjectConfig): void;
}) {
  const id = useId();
  const [form, setForm] = useState<TaskFormState>(() => formStateFor(config, task, account));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const date = new Date();

  const result = validateTaskForm(form);
  const errors = result.ok ? {} : result.errors;
  const primary = form.model === MODEL_OTHER ? form.customModel.trim() : form.model;
  const explicit = config.models?.[task] !== undefined;

  function change(patch: Partial<TaskFormState>) {
    setForm((f) => ({ ...f, ...patch }));
    setDone(false);
  }

  function changeModel(patch: Partial<TaskFormState>) {
    const next = { ...form, ...patch };
    const model = next.model === MODEL_OTHER ? next.customModel.trim() : next.model;
    change({ ...patch, level: model === '' ? next.level : levelFor(model, task, next.level) });
  }

  async function save() {
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      // read again so nothing else saved in the meantime is overwritten
      const current = await window.api.project.getConfig(novelPath);
      onSaved(
        await window.api.project.setConfig(novelPath, withTaskModel(current, task, result.value)),
      );
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const describedBy = (field: string, has: boolean) => (has ? `${id}-${field}-error` : undefined);

  return (
    <form
      aria-labelledby={`${id}-title`}
      className="border-border flex flex-col gap-3 rounded-md border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={`${id}-title`} className="text-sm font-semibold">
          {title}
        </h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setForm(recommendedState(task));
            setDone(false);
          }}
        >
          Usar recomendado
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        En uso: {effectiveText(config, task)}
        {explicit ? '' : ' (todavía no elegiste un modelo para esta tarea)'}
      </p>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-model`} className="text-muted-foreground text-xs">
          Modelo
        </label>
        <Select
          id={`${id}-model`}
          value={form.model}
          aria-invalid={errors.model !== undefined}
          aria-describedby={describedBy('model', errors.model !== undefined)}
          onChange={(e) => changeModel({ model: e.target.value })}
        >
          {modelChoices(task, account, date).map((c) => (
            <option key={c.id} value={c.id}>
              {c.text}
            </option>
          ))}
          <option value={MODEL_OTHER}>Otro…</option>
        </Select>
        {form.model === MODEL_OTHER ? (
          <Input
            aria-label={`${title}: identificador del modelo`}
            placeholder="gemini-..."
            autoComplete="off"
            spellCheck={false}
            value={form.customModel}
            aria-invalid={errors.model !== undefined}
            aria-describedby={describedBy('model', errors.model !== undefined)}
            onChange={(e) => changeModel({ customModel: e.target.value })}
          />
        ) : null}
        {errors.model ? (
          <p id={`${id}-model-error`} className="text-destructive text-xs">
            {errors.model}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-fallback`} className="text-muted-foreground text-xs">
          Respaldo (se usa si el modelo falla)
        </label>
        <Select
          id={`${id}-fallback`}
          value={form.fallback}
          aria-invalid={errors.fallback !== undefined}
          aria-describedby={describedBy('fallback', errors.fallback !== undefined)}
          onChange={(e) => change({ fallback: e.target.value })}
        >
          {fallbackChoices(task, account, primary, date).map((c) => (
            <option key={c.id} value={c.id}>
              {c.text}
            </option>
          ))}
          <option value={MODEL_OTHER}>Otro…</option>
        </Select>
        {form.fallback === MODEL_OTHER ? (
          <Input
            aria-label={`${title}: identificador del respaldo`}
            placeholder="gemini-..."
            autoComplete="off"
            spellCheck={false}
            value={form.customFallback}
            aria-invalid={errors.fallback !== undefined}
            aria-describedby={describedBy('fallback', errors.fallback !== undefined)}
            onChange={(e) => change({ customFallback: e.target.value })}
          />
        ) : null}
        {errors.fallback ? (
          <p id={`${id}-fallback-error`} className="text-destructive text-xs">
            {errors.fallback}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-level`} className="text-muted-foreground text-xs">
          Razonamiento
        </label>
        <Select
          id={`${id}-level`}
          value={form.level}
          aria-invalid={errors.level !== undefined}
          aria-describedby={describedBy('level', errors.level !== undefined)}
          onChange={(e) => change({ level: e.target.value as ThinkingLevel })}
        >
          {levelChoices(primary === '' ? form.model : primary).map((l) => (
            <option key={l.id} value={l.id}>
              {l.text}
            </option>
          ))}
        </Select>
        {errors.level ? (
          <p id={`${id}-level-error`} className="text-destructive text-xs">
            {errors.level}
          </p>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Los tokens de razonamiento se cobran como salida: más nivel, más costo.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy || !result.ok}>
          Guardar modelos de {task === 'extraction' ? 'extracción' : 'traducción'}
        </Button>
        {done ? (
          <span role="status" className="text-status-match text-xs">
            Guardado
          </span>
        ) : null}
      </div>
      {error ? <ErrorNotice title="No se pudo guardar el modelo" message={error} /> : null}
    </form>
  );
}
