import type { Rates } from './cost';
import { DEFAULT_MODEL, type ProjectConfig, type TaskModel, type ThinkingLevel } from './schemas';

export type ModelTask = 'extraction' | 'translation';
export type ModelRole = ModelTask | 'translation-cheap' | 'fallback';
export type ModelTier = 'top' | 'pro' | 'flash' | 'lite';

/** Standard paid rates in USD per million tokens, valid from `effectiveFrom` (YYYY-MM-DD, UTC; absent = always). */
export interface PriceEntry extends Rates {
  effectiveFrom?: string;
}

export interface ModelInfo {
  id: string;
  /** Short Spanish description for the selector. */
  label: string;
  tier: ModelTier;
  /** Empty while the price is not confirmed: costs of that model are not estimated. */
  prices: PriceEntry[];
  thinkingLevels: ThinkingLevel[];
  defaultThinkingLevel: ThinkingLevel;
  /** Not available on the free tier. */
  paidOnly: boolean;
  recommendedFor: ModelRole[];
}

const ALL_LEVELS: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high', 'xhigh'];
const FROM_LOW: ThinkingLevel[] = ['low', 'medium', 'high', 'xhigh'];
const flat = (inputPerMillion: number, outputPerMillion: number): PriceEntry[] => [
  { inputPerMillion, outputPerMillion },
];

/** Gemini text models known to the app (official prices of ai.google.dev, see odd/tasks/models.md L2). */
export const MODEL_CATALOG: readonly ModelInfo[] = [
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon: el más capaz y caro, solo de pago',
    tier: 'top',
    prices: flat(4, 20),
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'high',
    paidOnly: true,
    recommendedFor: [],
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon: muy capaz, solo de pago',
    tier: 'pro',
    prices: flat(3, 15),
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'high',
    paidOnly: true,
    recommendedFor: [],
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium: equilibrado, recomendado para extraer y traducir',
    tier: 'flash',
    prices: flat(1.5, 7.5),
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'high',
    paidOnly: false,
    recommendedFor: ['extraction', 'translation'],
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen: mismo precio que Helium, recomendado como respaldo',
    tier: 'flash',
    prices: flat(1.5, 7.5),
    thinkingLevels: FROM_LOW,
    defaultThinkingLevel: 'high',
    paidOnly: false,
    recommendedFor: ['fallback'],
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash: barato hasta el 31/12/2026, luego sube al precio de Helium',
    tier: 'flash',
    prices: [
      { inputPerMillion: 0.75, outputPerMillion: 3.75 },
      { effectiveFrom: '2027-01-01', inputPerMillion: 1.5, outputPerMillion: 7.5 },
    ],
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'high',
    paidOnly: false,
    recommendedFor: [],
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash: precio sin confirmar',
    tier: 'flash',
    prices: [],
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'high',
    paidOnly: false,
    recommendedFor: [],
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite: el más barato, pensado para traducir y extraer en volumen',
    tier: 'lite',
    prices: flat(0.3, 2.5),
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'minimal',
    paidOnly: false,
    recommendedFor: ['translation-cheap'],
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite: precio sin confirmar',
    tier: 'lite',
    prices: [],
    thinkingLevels: ALL_LEVELS,
    defaultThinkingLevel: 'minimal',
    paidOnly: false,
    recommendedFor: [],
  },
];

/** Recommended model, thinking level and fallback of each task (odd/tasks/models.md L3). */
export const RECOMMENDED = {
  extraction: {
    model: 'gemini-helium',
    thinkingLevel: 'medium',
    fallback: 'gemini-4-hydrogen',
  },
  translation: {
    model: 'gemini-helium',
    thinkingLevel: 'low',
    fallback: 'gemini-4-hydrogen',
  },
} as const satisfies Record<ModelTask, Required<TaskModel>>;

export const findModel = (id: string): ModelInfo | undefined =>
  MODEL_CATALOG.find((m) => m.id === id);

/** False only when the catalog knows the model and it lacks that level; unknown models are given the benefit of the doubt. */
export function supportsThinkingLevel(model: string, level: ThinkingLevel): boolean {
  const info = findModel(model);
  return info === undefined || info.thinkingLevels.includes(level);
}

/**
 * Model of a task: the explicit `models.<task>` wins; otherwise the legacy `model` field with the task's
 * recommended thinking level, when the catalog says the model supports it.
 */
export function taskModel(
  config: Pick<ProjectConfig, 'model' | 'models'>,
  task: ModelTask,
): TaskModel {
  const explicit = config.models?.[task];
  if (explicit) return explicit;
  const model = config.model || DEFAULT_MODEL;
  const level = RECOMMENDED[task].thinkingLevel;
  return findModel(model)?.thinkingLevels.includes(level)
    ? { model, thinkingLevel: level }
    : { model };
}
