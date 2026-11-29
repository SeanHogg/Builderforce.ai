/**
 * Controller tuning — the ONE place the online learner (`../learning`) is joined to the
 * adaptive controller (`./controller`).
 *
 * The learner is suggestion-only: it turns measured outcomes into a recommendation (a
 * strategy plus the plain-data config deltas it implies) and never touches another module.
 * This file is the caller that applies a recommendation: each completed run is observed,
 * and when the learner now prefers a different device strategy than the one just used its
 * deltas are merged into the controller's config — through a whitelist, so a recommendation
 * can only ever move the fields the controller documents as tunable.
 *
 * Cost is MS PER GENERATED TOKEN, not the run's wall clock: the same prompt bucket
 * produces answers of very different lengths, so a total would compare answers, not
 * devices.
 */

import { createLearner, observationFromExecution } from '../learning/learner';
import type { ConfigDeltaField, Learner, LearnerConfig, Recommendation, SafeStrategy } from '../learning/types';
import type { AdaptiveController } from './controller';
import type { ControllerConfig, ExecutionOutcome } from './types';

/** The device strategies a single-engine host can run, each with the config it implies. */
export const DEVICE_STRATEGIES: readonly SafeStrategy[] = [
  {
    id: 'cpu-only',
    validated: true,
    deltas: [
      { field: 'cpuOnly', value: true },
      { field: 'gpuPreferred', value: false },
    ],
  },
  {
    id: 'gpu-only',
    validated: true,
    deltas: [
      { field: 'cpuOnly', value: false },
      { field: 'gpuPreferred', value: true },
    ],
  },
];

/** The strategy an outcome ran: a single engine opens either the GPU or the CPU. */
export const deviceStrategyOf = (outcome: ExecutionOutcome): 'cpu-only' | 'gpu-only' =>
  outcome.decision.plan.backend === 'cpu' ? 'cpu-only' : 'gpu-only';

/** The controller config a recommendation's deltas move. Unknown fields and wrong types are ignored. */
export function configPatchFromDeltas(deltas: ReadonlyArray<ConfigDeltaField>): Partial<ControllerConfig> {
  const patch: Partial<ControllerConfig> = {};
  for (const { field, value } of deltas) {
    if ((field === 'cpuOnly' || field === 'gpuPreferred') && typeof value === 'boolean') patch[field] = value;
    else if ((field === 'heterogeneityMargin' || field === 'transferSyncPenaltyMs') && typeof value === 'number') patch[field] = value;
  }
  return patch;
}

export interface ControllerTuning {
  /** Observe a finished run; returns the recommendation it APPLIED, or undefined when
   *  the strategy stayed (or the run carried no usable signal). */
  record(outcome: ExecutionOutcome): Recommendation | undefined;
  readonly learner: Learner;
}

export interface ControllerTuningOptions {
  learner?: LearnerConfig;
  /** Told what was applied (the reasoning trail's last line). */
  onApplied?: (recommendation: Recommendation) => void;
}

export function createControllerTuning(controller: AdaptiveController, options: ControllerTuningOptions = {}): ControllerTuning {
  const learner = createLearner(options.learner);
  for (const strategy of DEVICE_STRATEGIES) learner.register(strategy);

  return {
    learner,
    record(outcome) {
      const tokens = outcome.tokens ?? 0;
      if (tokens <= 0 || !Number.isFinite(outcome.measuredCostMs)) return undefined;
      const used = deviceStrategyOf(outcome);
      const observation = { ...observationFromExecution(outcome), strategy: used, costMs: outcome.measuredCostMs / tokens };
      learner.observe(observation);
      const recommendation = learner.recommend(observation.signature, used);
      if (recommendation.strategy === used) return undefined;
      if (!learner.apply(recommendation)) return undefined;
      controller.configure(configPatchFromDeltas(recommendation.deltas));
      options.onApplied?.(recommendation);
      return recommendation;
    },
  };
}
