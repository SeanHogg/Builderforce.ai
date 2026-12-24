/**
 * What the training Studio may offer: the trainable methods, and for one method the
 * executors from `TRAIN_EXECUTORS` with the formats each can produce. Pure projections of
 * the `@builderforce/model-artifact` registry — `pickExecutor` stays the whole rule; this
 * only says, per executor row, why it cannot be chosen.
 */

import {
  TRAIN_EXECUTORS,
  TRAIN_METHODS,
  pickExecutor,
  type ArtifactFormat,
  type TrainExecutor,
  type TrainExecutorId,
  type TrainMethodEntry,
} from '@builderforce/model-artifact';
import { isBrowserTrainMethod, type BrowserTrainMethod } from './browserRungs';

export interface TrainableMethodEntry extends TrainMethodEntry {
  id: BrowserTrainMethod;
}

/** Every method that trains weights — `rag-index` trains none, so it is not a training choice. */
export const TRAINABLE_METHODS: readonly TrainableMethodEntry[] = TRAIN_METHODS.filter(
  (entry): entry is TrainableMethodEntry => isBrowserTrainMethod(entry.id),
);

/**
 * Why an executor row cannot be picked: it cannot run this method, the registry keeps it
 * disabled on this release, or (browser only) the base exceeds the in-browser limit.
 */
export type ExecutorUnavailable = 'executor-unsupported' | 'executor-disabled' | 'exceeds-browser-limit';

export interface ExecutorChoice {
  id: TrainExecutorId;
  /** The formats it produces for the method, in registry order (the first is the default). */
  formats: ArtifactFormat[];
  unavailable?: ExecutorUnavailable;
}

export interface ExecutorContext {
  /** Whether the selected base fits the in-browser trainer (`canTrainInBrowser`). */
  browserFits: boolean;
}

export function executorChoices(
  method: BrowserTrainMethod,
  { browserFits }: ExecutorContext,
  executors: readonly TrainExecutor[] = TRAIN_EXECUTORS,
): ExecutorChoice[] {
  return executors.map((executor) => {
    const formats = executor.supports.filter((pair) => pair.method === method).map((pair) => pair.format);
    if (formats.length === 0) return { id: executor.id, formats, unavailable: 'executor-unsupported' as const };
    if (!executor.enabled) return { id: executor.id, formats, unavailable: 'executor-disabled' as const };
    if (executor.id === 'browser-webgpu' && !browserFits) return { id: executor.id, formats, unavailable: 'exceeds-browser-limit' as const };
    return { id: executor.id, formats };
  });
}

/** The chosen executor if it can be picked, else the first that can (a too-large base falls to the notebook). */
export function resolveExecutor(choices: readonly ExecutorChoice[], wanted: TrainExecutorId): ExecutorChoice | null {
  const chosen = choices.find((choice) => choice.id === wanted && !choice.unavailable);
  return chosen ?? choices.find((choice) => !choice.unavailable) ?? null;
}

/** The chosen format if the executor produces it, else its default (the first it lists). */
export function resolveFormat(choice: ExecutorChoice, wanted: ArtifactFormat | null): ArtifactFormat {
  return wanted && choice.formats.includes(wanted) ? wanted : choice.formats[0]!;
}

export type TargetRefusal = 'method-cannot-produce-format' | 'no-executor' | 'executor-disabled' | 'executor-unsupported';

/**
 * The registry's own verdict on (method, format, executor): `pickExecutor` must land on
 * exactly the executor the person chose, or the server would run it elsewhere.
 */
export function checkTarget(method: BrowserTrainMethod, format: ArtifactFormat, executor: TrainExecutorId): { ok: true } | { ok: false; reason: TargetRefusal } {
  const pick = pickExecutor(format, method);
  if (!pick.ok) return { ok: false, reason: pick.reason };
  return pick.executor.id === executor ? { ok: true } : { ok: false, reason: 'executor-unsupported' };
}
