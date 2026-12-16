/**
 * AHEC controller — the Adaptive Heterogeneous Execution Controller.
 *
 * Owns the decide -> execute -> measure loop. For each request it:
 *   1. probes hardware facts (`@seanhogg/builderforce-memory-engine/device`),
 *   2. builds an explainable execution plan (cost-based, CPU-first),
 *   3. routes local vs remote (local-only unless configured otherwise),
 *   4. drives an injected executor — or, when the caller streams the answer itself (a page
 *      engine), hands the decision back (`decide`) and takes the measurement (`complete`),
 *   5. measures its own overhead against the benefit the plan provided.
 *
 * CPU-only is a first-class configuration; heterogeneous execution is enabled
 * only when the plan estimates it beats CPU-only by the configured margin.
 */

import {
  detectCrossOriginIsolated,
  detectSharedArrayBuffer,
  detectWasmSimd,
  hasWebGpu,
  probeHardwareConcurrency,
  probeRamBytes,
} from '@seanhogg/builderforce-memory-engine/device';
import { estimateTokens } from '@seanhogg/builderforce-memory/tokens';
import { now as nowMs } from '../clock';
import { estimateWeightBytes } from '@seanhogg/builderforce-local-inference';
import { planExecution } from './planner';
import type {
  ControllerConfig,
  ExecutionDecision,
  ExecutionOutcome,
  ExecutorLike,
  HardwareProfile,
  WorkloadProfile,
} from './types';

/** A linear layer graph derived from the workload, for the planner to partition. */
function defaultGraph(workload: WorkloadProfile) {
  // A coarse 12-layer transformer-style graph sized to the model. The planner
  // only needs relative per-layer costs to pick a split point.
  const layers = 12;
  const attentionFraction = workload.attentionFraction ?? 0.25;
  const base = (workload.promptTokens + workload.decodeTokens) / layers;
  return {
    layers: Array.from({ length: layers }, (_, i) => {
      const isAttention = (i % Math.max(1, Math.round(1 / Math.max(attentionFraction, 0.01)))) === 0;
      const cpuCostMs = base * (isAttention ? 1.2 : 1.0);
      return {
        id: `L${i}`,
        cpuCostMs,
        gpuCostMs: cpuCostMs * 0.3,
        inputBytes: 1024 * workload.promptTokens * 2,
      };
    }),
  };
}

/** Probe hardware facts from the environment (never throws; facts not gates). */
export function probeHardware(): HardwareProfile {
  return {
    cores: probeHardwareConcurrency() ?? 4,
    wasmSimd: detectWasmSimd(),
    webgpu: hasWebGpu(),
    crossOriginIsolated: detectCrossOriginIsolated(),
    sharedArrayBuffer: detectSharedArrayBuffer(),
    ramBytes: probeRamBytes(),
  };
}

export interface ControllerModel {
  id: string;
  paramsB: number;
  quantization: 'q4' | 'q5' | 'q8' | 'fp16';
}

export interface ControllerRequest {
  prompt: string;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Facts the caller knows better than this realm's probe (e.g. the device record's GPU),
   *  laid over the probed hardware for THIS decision only. */
  hardware?: Partial<HardwareProfile>;
}

/** What the caller measured running a decision. */
export interface ExecutionMeasurement {
  /** Wall-clock ms the engine took. */
  measuredCostMs: number;
  /** Tokens produced, when known. */
  tokens?: number;
}

export interface AdaptiveController {
  /** Decide (and execute) one request through the injected executor. */
  execute(model: ControllerModel, request: ControllerRequest): Promise<ExecutionOutcome>;
  /** Decide one request WITHOUT running it: the caller runs the engine on the plan's
   *  backend and reports back through {@link complete}. */
  decide(model: ControllerModel, request: ControllerRequest): { decision: ExecutionDecision; overheadMs: number };
  /** Account a decision the caller ran itself; returns the same outcome `execute` would. */
  complete(decided: { decision: ExecutionDecision; overheadMs: number }, measured: ExecutionMeasurement): ExecutionOutcome;
  /** Merge a config change (a learner recommendation the caller applied) into the live config. */
  configure(patch: Partial<ControllerConfig>): void;
  /** The live config. */
  config(): Readonly<ControllerConfig>;
  /** Aggregate controller statistics (overhead vs benefit accounting). */
  stats(): { runs: number; totalOverheadMs: number; totalBenefitMs: number; lastDecision?: ExecutionDecision };
  /** The most recent explainable decision, for audit/UI. */
  lastDecision(): ExecutionDecision | undefined;
}

export function createAdaptiveController(
  executor: ExecutorLike | undefined,
  initialConfig: ControllerConfig = {},
): AdaptiveController {
  let config: ControllerConfig = { ...initialConfig };
  // Probe once; the controller treats hardware as stable within a session.
  const hardware = config.hardwareOverride ?? probeHardware();
  let last: ExecutionDecision | undefined;
  let runs = 0;
  let totalOverheadMs = 0;
  let totalBenefitMs = 0;

  const decide: AdaptiveController['decide'] = (model, request) => {
    const workload: WorkloadProfile = {
      paramsB: model.paramsB,
      quantization: model.quantization,
      promptTokens: Math.max(1, estimateTokens(request.prompt)),
      decodeTokens: request.maxTokens ?? 128,
      residentBytes: estimateWeightBytes(model.paramsB, model.quantization, 1.2),
    };

    const facts: HardwareProfile = request.hardware ? { ...hardware, ...request.hardware } : hardware;
    const planStart = nowMs();
    const plan = planExecution({ workload, hardware: facts, graph: defaultGraph(workload), config });
    const overheadMs = nowMs() - planStart;

    const route = config.allowRemote === true && facts.webgpu === false && workload.paramsB > 13
      ? ('remote' as const)
      : ('local' as const);
    const decision: ExecutionDecision = { plan, route, hardware: facts, workload };
    if (route === 'remote') {
      decision.plan.reasoning.push('remote route: model too large for local memory and remote allowed');
    }
    last = decision;
    config.onDecision?.(decision);
    return { decision, overheadMs };
  };

  const complete: AdaptiveController['complete'] = ({ decision, overheadMs }, measured) => {
    const benefitMs = decision.plan.estimatedCostMs - measured.measuredCostMs;
    runs += 1;
    totalOverheadMs += overheadMs;
    totalBenefitMs += benefitMs;
    return {
      decision,
      measuredCostMs: measured.measuredCostMs,
      overheadMs,
      benefitMs,
      ...(measured.tokens !== undefined ? { tokens: measured.tokens } : {}),
    };
  };

  return {
    decide,
    complete,
    async execute(model, request) {
      if (!executor) throw new Error('AdaptiveController.execute needs an executor');
      const decided = decide(model, request);
      const execStart = nowMs();
      const stream = executor.generate(
        { id: model.id, paramsB: model.paramsB, quantization: model.quantization },
        { prompt: request.prompt, maxTokens: request.maxTokens ?? 128, signal: request.signal },
      );
      let tokens = 0;
      for await (const event of stream) {
        if (event.token) tokens += 1;
      }
      return complete(decided, { measuredCostMs: nowMs() - execStart, tokens });
    },
    configure(patch) {
      config = { ...config, ...patch };
    },
    config: () => config,
    stats() {
      return { runs, totalOverheadMs, totalBenefitMs, lastDecision: last };
    },
    lastDecision() {
      return last;
    },
  };
}
