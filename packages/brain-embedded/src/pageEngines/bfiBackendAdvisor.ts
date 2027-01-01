/**
 * Which device backend `bfi` opens — WebGPU or the CPU — when a model fits BOTH.
 *
 * `localModelFit` answers "does it fit, and where" with the first backend that holds the
 * model (WebGPU, then CPU). When the device record says the model fits on each, that is a
 * COST question, and it is the adaptive controller's (`execution/adaptive`): its plan
 * picks the backend, its reasoning trail is logged through the engine's decision sink, and
 * the answer's measured speed (ms per generated token, from the engine's own chunk stream)
 * goes to the online learner, whose recommendation moves the controller's config for the
 * next turn (`execution/adaptive/tuning.ts`). The learner stays suggestion-only; the
 * advisor is the caller that applies.
 *
 * When only one backend fits there is nothing to choose: the fit stands, unobserved.
 */

import {
  localModelFit,
  type LocalBackend,
  type LocalCatalogModel,
  type LocalDeviceSupport,
  type LocalModelFit,
} from '@seanhogg/builderforce-local-inference';
import { createAdaptiveController, type ControllerModel } from '../execution/adaptive/controller';
import { createControllerTuning } from '../execution/adaptive/tuning';
import type { ControllerConfig } from '../execution/adaptive/types';
import { now } from '../execution/clock';
import type { LearnerConfig } from '../execution/learning/types';
import { restrictBackends } from './bfiSupport';
import { reportPageEngineDecision, reportPageEngineFailure } from './engineFailure';
import { hasTools, type ChatCompletionChunk, type ChatCompletionsRequest } from './types';
import { BFI_PREWARM_REF } from './prewarm';

/** Where one turn runs, and how to watch it run. */
export interface BfiPlacement {
  fit: LocalModelFit;
  /** The turn's chunks, passed through unchanged; a completed answer is reported to the learner. */
  observe(chunks: AsyncGenerator<ChatCompletionChunk>): AsyncGenerator<ChatCompletionChunk>;
}

export interface BfiBackendAdvisor {
  /** `contextFor`: the window each backend would SERVE this model — a turn is never moved to a
   *  backend whose window cannot hold it (the probe reported the fit's backend window). */
  place(
    row: LocalCatalogModel,
    servable: LocalDeviceSupport,
    body: ChatCompletionsRequest,
    contextFor: (backend: LocalBackend) => Promise<number>,
  ): Promise<BfiPlacement>;
}

export interface BfiBackendAdvisorOptions {
  /** Native hosts with high GPU startup cost. Never displace a loaded GPU for this shortcut. */
  preferCpuStartup?: () => boolean;
  controller?: ControllerConfig;
  learner?: LearnerConfig;
}

const unobserved = (fit: LocalModelFit): BfiPlacement => ({ fit, observe: (chunks) => chunks });

/** Bonsai ships 1-bit/q4 weights; the controller's footprint model has no 1-bit bucket. */
const modelOf = (row: LocalCatalogModel): ControllerModel => ({ id: row.model, paramsB: row.params / 1e9, quantization: 'q4' });

const maxTokensOf = (body: ChatCompletionsRequest): number | undefined => {
  const n = body.max_tokens ?? body.max_completion_tokens;
  return typeof n === 'number' && n > 0 ? n : undefined;
};

export function createBfiBackendAdvisor(options: BfiBackendAdvisorOptions = {}): BfiBackendAdvisor {
  const controller = createAdaptiveController(undefined, options.controller);
  const tuning = createControllerTuning(controller, {
    ...(options.learner ? { learner: options.learner } : {}),
    onApplied: (recommendation) => reportPageEngineDecision('bfi', 'tuning', [recommendation.reason, `now ${recommendation.strategy}`]),
  });

  return {
    async place(row, servable, body, contextFor) {
      const fit = localModelFit(row, servable);
      if (!fit.fits) return unobserved(fit);
      // Ask each backend alone: only a model that fits on BOTH has a choice to make.
      const onGpu = localModelFit(row, restrictBackends(servable, ['webgpu']));
      const onCpu = localModelFit(row, restrictBackends(servable, ['cpu']));
      if (!onGpu.fits || !onCpu.fits) return unobserved(fit);

      const ramBytes = servable.backends?.cpu?.deviceMemoryBytes;
      const maxTokens = maxTokensOf(body);
      const prompt = JSON.stringify(body.messages ?? '');
      const decided = controller.decide(modelOf(row), {
        prompt,
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        hardware: { webgpu: true, ...(ramBytes ? { ramBytes } : {}) },
      });
      const { plan: planned, workload } = decided.decision;
      const reasoning = [...planned.reasoning];
      let backend = planned.backend;
      // Native GPU startup can cost more than a compact Bonsai turn. Keep the
      // controller's context guard and leave the generation budget untouched.
      const shortStartup = row.ref === BFI_PREWARM_REF && options.preferCpuStartup?.()
        && prompt.length <= 512 && !hasTools(body) && (maxTokens === undefined || maxTokens <= 64);
      if (shortStartup) {
        backend = 'cpu';
        reasoning.push('short native turn avoids GPU startup');
      }
      if (backend !== fit.backend) {
        // The probe reported the window of the fit's backend; never move a turn to one that cannot hold it.
        const needed = workload.promptTokens + workload.decodeTokens;
        const window = await contextFor(backend);
        if (needed > window) {
          reasoning.push(`kept ${fit.backend}: the ${backend} window (${window} tokens) cannot hold ~${needed}`);
          backend = fit.backend;
        }
      }
      // What RAN is what the learner must see: the decision carries the backend actually opened.
      const ran = { ...decided, decision: { ...decided.decision, plan: { ...planned, backend, strategy: backend === 'cpu' ? 'cpu-only' as const : 'gpu-only' as const, reasoning } } };
      reportPageEngineDecision('bfi', 'backend', [`${row.model} on ${backend}`, ...reasoning]);
      // Do not train the steady-state controller on a startup override.
      if (shortStartup && backend === 'cpu') return unobserved(onCpu);

      async function* observe(chunks: AsyncGenerator<ChatCompletionChunk>): AsyncGenerator<ChatCompletionChunk> {
        const start = now();
        let tokens = 0;
        for await (const chunk of chunks) {
          if (chunk.choices[0]?.delta.content) tokens += 1;
          yield chunk;
        }
        // The answer is already delivered: learning from it must never fail the turn.
        try {
          tuning.record(controller.complete(ran, { measuredCostMs: now() - start, tokens }));
        } catch (e) {
          reportPageEngineFailure('bfi', 'tuning', e);
        }
      }
      return { fit: backend === 'cpu' ? onCpu : onGpu, observe };
    },
  };
}
