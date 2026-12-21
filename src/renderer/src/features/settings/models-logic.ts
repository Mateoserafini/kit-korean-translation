import {
  MODEL_CATALOG,
  RECOMMENDED,
  findModel,
  priceFor,
  taskModel,
  type AvailableModel,
  type ListModelsResult,
  type ModelTask,
  type ProjectConfig,
  type TaskModel,
  type ThinkingLevel,
} from '@core/index';
import { parseModel } from './model';

/** Select value of the free-text id option. */
export const MODEL_OTHER = '__other__';
/** Select value of "no fallback". */
export const FALLBACK_NONE = '__none__';

export interface Choice {
  id: string;
  text: string;
}

/** What the form of one task holds: a select value (a model id or `MODEL_OTHER`) plus the free-text ids. */
export interface TaskFormState {
  model: string;
  customModel: string;
  fallback: string;
  customFallback: string;
  level: ThinkingLevel;
}

const ALL_LEVELS: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high', 'xhigh'];
const LEVEL_LABELS: Record<ThinkingLevel, string> = {
  minimal: 'Mínimo',
  low: 'Bajo',
  medium: 'Medio',
  high: 'Alto',
  xhigh: 'Muy alto',
};
const money = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const levelLabel = (level: ThinkingLevel): string => LEVEL_LABELS[level];

/** Price per million tokens on `date`; unknown models never get a price. */
export function priceText(model: string, date: Date): string {
  const rates = priceFor(model, date);
  if (rates) {
    return `USD ${money.format(rates.inputPerMillion)} de entrada y ${money.format(rates.outputPerMillion)} de salida por millón`;
  }
  return findModel(model) ? 'precio desconocido' : 'sin precio conocido';
}

function describe(id: string, date: Date, recommended: boolean): string {
  const info = findModel(id);
  if (!info) return `${id}: ${priceText(id, date)}`;
  const paid = info.paidOnly && !info.label.includes('solo de pago') ? ', solo de pago' : '';
  const text = `${info.label}. ${priceText(id, date)}${paid}`;
  return recommended ? `${text} (recomendado)` : text;
}

/** Catalog first, then the account models the catalog does not know (once each). */
function allIds(account: readonly AvailableModel[] | null): string[] {
  const ids = MODEL_CATALOG.map((m) => m.id);
  for (const m of account ?? []) if (!ids.includes(m.id)) ids.push(m.id);
  return ids;
}

export function modelChoices(
  task: ModelTask,
  account: readonly AvailableModel[] | null,
  date: Date,
): Choice[] {
  return allIds(account).map((id) => ({
    id,
    text: describe(id, date, id === RECOMMENDED[task].model),
  }));
}

/** "Sin respaldo" plus the same choices, without the primary (a fallback must differ from it). */
export function fallbackChoices(
  task: ModelTask,
  account: readonly AvailableModel[] | null,
  primary: string,
  date: Date,
): Choice[] {
  return [
    { id: FALLBACK_NONE, text: 'Sin respaldo' },
    ...allIds(account)
      .filter((id) => id !== primary)
      .map((id) => ({ id, text: describe(id, date, id === RECOMMENDED[task].fallback) })),
  ];
}

const supportedLevels = (model: string): ThinkingLevel[] =>
  findModel(model)?.thinkingLevels ?? ALL_LEVELS;

export const levelChoices = (model: string): { id: ThinkingLevel; text: string }[] =>
  supportedLevels(model).map((id) => ({ id, text: LEVEL_LABELS[id] }));

/** Recommended level of the task when the model supports it, else the model's own default. */
function defaultLevel(model: string, task: ModelTask): ThinkingLevel {
  const wanted = RECOMMENDED[task].thinkingLevel;
  const info = findModel(model);
  if (!info || info.thinkingLevels.includes(wanted)) return wanted;
  return info.defaultThinkingLevel;
}

/** A level the model supports: the given one when valid, else the task default. */
export function levelFor(model: string, task: ModelTask, level?: ThinkingLevel): ThinkingLevel {
  return level && supportedLevels(model).includes(level) ? level : defaultLevel(model, task);
}

function split(
  id: string | undefined,
  known: readonly string[],
  none: string,
): { choice: string; custom: string } {
  if (id === undefined) return { choice: none, custom: '' };
  return known.includes(id) ? { choice: id, custom: '' } : { choice: MODEL_OTHER, custom: id };
}

/** Form of a task from what is in effect (the explicit `models.<task>` or the legacy `model`). */
export function formStateFor(
  config: ProjectConfig,
  task: ModelTask,
  account: readonly AvailableModel[] | null,
): TaskFormState {
  const effective = taskModel(config, task);
  const ids = allIds(account);
  const model = split(effective.model, ids, MODEL_OTHER);
  const fallback = split(effective.fallback, ids, FALLBACK_NONE);
  return {
    model: model.choice,
    customModel: model.custom,
    fallback: fallback.choice,
    customFallback: fallback.custom,
    level: levelFor(effective.model, task, effective.thinkingLevel),
  };
}

export function recommendedState(task: ModelTask): TaskFormState {
  const r = RECOMMENDED[task];
  return {
    model: r.model,
    customModel: '',
    fallback: r.fallback,
    customFallback: '',
    level: r.thinkingLevel,
  };
}

export type TaskFormResult =
  | { ok: true; value: TaskModel }
  | { ok: false; errors: { model?: string; fallback?: string; level?: string } };

export function validateTaskForm(form: TaskFormState): TaskFormResult {
  const errors: { model?: string; fallback?: string; level?: string } = {};
  const primary = parseModel(form.model === MODEL_OTHER ? form.customModel : form.model);
  if (!primary.ok) errors.model = primary.message;
  let fallback: string | undefined;
  if (form.fallback !== FALLBACK_NONE) {
    const parsed = parseModel(form.fallback === MODEL_OTHER ? form.customFallback : form.fallback);
    if (!parsed.ok) errors.fallback = parsed.message;
    else if (primary.ok && parsed.model === primary.model) {
      errors.fallback = 'El respaldo debe ser distinto del modelo principal.';
    } else fallback = parsed.model;
  }
  if (primary.ok && !supportedLevels(primary.model).includes(form.level)) {
    errors.level = 'Este modelo no admite el nivel de razonamiento elegido.';
  }
  if (!primary.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      model: primary.model,
      ...(fallback === undefined ? {} : { fallback }),
      thinkingLevel: form.level,
    },
  };
}

/** Same config with the model of one task replaced; every other field and the other task stay. */
export const withTaskModel = (
  config: ProjectConfig,
  task: ModelTask,
  value: TaskModel,
): ProjectConfig => ({ ...config, models: { ...config.models, [task]: value } });

/** The Spanish error of a failed "Ver modelos de mi cuenta", or null when it worked. */
export const accountModelsError = (result: ListModelsResult): string | null =>
  result.ok ? null : result.error;

/** One line with what is in effect for a task. */
export function effectiveText(config: ProjectConfig, task: ModelTask): string {
  const t = taskModel(config, task);
  const level = t.thinkingLevel
    ? `razonamiento ${levelLabel(t.thinkingLevel).toLowerCase()}`
    : 'razonamiento por defecto del modelo';
  return `${t.model}, ${t.fallback ? `respaldo ${t.fallback}` : 'sin respaldo'}, ${level}`;
}
