import { describe, expect, it, vi } from 'vitest';
import { createAdaptiveController } from './controller';
import { planExecution } from './planner';
import { configPatchFromDeltas, createControllerTuning, deviceStrategyOf, DEVICE_STRATEGIES } from './tuning';
import type { ExecutionOutcome, HardwareProfile, WorkloadProfile } from './types';

const GPU_HW: HardwareProfile = {
  cores: 8,
  wasmSimd: true,
  webgpu: true,
  crossOriginIsolated: false,
  sharedArrayBuffer: false,
  ramBytes: 8 * 1024 * 1024 * 1024,
};
const CPU_HW: HardwareProfile = { ...GPU_HW, webgpu: false };

const MODEL = { id: 'm1', paramsB: 1.1, quantization: 'q4' as const };
const REQUEST = { prompt: 'hello world', maxTokens: 64 };

/** A workload so small the CPU plan wins on cost even with a GPU present. */
const TINY: WorkloadProfile = { paramsB: 0.0001, quantization: 'q4', promptTokens: 100, decodeTokens: 128, residentBytes: 1e8 };
const GRAPH = {
  layers: Array.from({ length: 12 }, (_, i) => ({ id: `L${i}`, cpuCostMs: 0.001, gpuCostMs: 0.01, inputBytes: 2048 })),
};

describe('planner device backend', () => {
  it('regression: a cpu-only plan opens the CPU backend and a plan that uses the GPU opens WebGPU', () => {
    const cpu = planExecution({ workload: TINY, hardware: CPU_HW, graph: GRAPH, config: {} });
    expect(cpu.strategy).toBe('cpu-only');
    expect(cpu.backend).toBe('cpu');
    const gpu = planExecution({
      workload: { paramsB: 1.1, quantization: 'q4', promptTokens: 64, decodeTokens: 128, residentBytes: 6.6e8 },
      hardware: GPU_HW,
      graph: { layers: GRAPH.layers.map((l) => ({ ...l, cpuCostMs: 10, gpuCostMs: 3 })) },
      config: {},
    });
    expect(gpu.strategy).not.toBe('cpu-only');
    expect(gpu.backend).toBe('webgpu');
  });

  it('regression: gpuPreferred overrides a cheaper CPU plan when a GPU is usable, and says why', () => {
    const base = planExecution({ workload: TINY, hardware: GPU_HW, graph: GRAPH, config: {} });
    expect(base.strategy).toBe('cpu-only');
    const preferred = planExecution({ workload: TINY, hardware: GPU_HW, graph: GRAPH, config: { gpuPreferred: true } });
    expect(preferred.strategy).toBe('gpu-only');
    expect(preferred.backend).toBe('webgpu');
    expect(preferred.reasoning.join(' ')).toMatch(/preferred by learned config/);
  });

  it('regression: gpuPreferred never overrides cpuOnly nor applies without a GPU', () => {
    expect(planExecution({ workload: TINY, hardware: GPU_HW, graph: GRAPH, config: { gpuPreferred: true, cpuOnly: true } }).strategy).toBe('cpu-only');
    expect(planExecution({ workload: TINY, hardware: CPU_HW, graph: GRAPH, config: { gpuPreferred: true } }).strategy).toBe('cpu-only');
  });
});

describe('controller decide / complete / configure', () => {
  it('decide plans without running anything, and complete accounts what the caller measured', () => {
    const onDecision = vi.fn();
    const controller = createAdaptiveController(undefined, { hardwareOverride: GPU_HW, onDecision });
    const decided = controller.decide(MODEL, REQUEST);
    expect(onDecision).toHaveBeenCalledTimes(1);
    expect(decided.decision.plan.reasoning.length).toBeGreaterThan(0);
    expect(controller.stats().runs).toBe(0);
    const outcome = controller.complete(decided, { measuredCostMs: 500, tokens: 20 });
    expect(outcome.tokens).toBe(20);
    expect(outcome.benefitMs).toBe(decided.decision.plan.estimatedCostMs - 500);
    expect(controller.stats().runs).toBe(1);
  });

  it('regression: execute without an executor is refused, not silently run', async () => {
    const controller = createAdaptiveController(undefined, { hardwareOverride: GPU_HW });
    await expect(controller.execute(MODEL, REQUEST)).rejects.toThrow(/needs an executor/);
  });

  it('regression: a per-request hardware fact overlays the probe for that decision only', () => {
    const controller = createAdaptiveController(undefined, { hardwareOverride: CPU_HW });
    const withGpu = controller.decide(MODEL, { ...REQUEST, hardware: { webgpu: true } });
    expect(withGpu.decision.hardware.webgpu).toBe(true);
    expect(withGpu.decision.plan.backend).toBe('webgpu');
    const without = controller.decide(MODEL, REQUEST);
    expect(without.decision.hardware.webgpu).toBe(false);
    expect(without.decision.plan.backend).toBe('cpu');
  });

  it('configure merges into the live config and the next decision honours it', () => {
    const controller = createAdaptiveController(undefined, { hardwareOverride: GPU_HW });
    expect(controller.decide(MODEL, REQUEST).decision.plan.backend).toBe('webgpu');
    controller.configure({ cpuOnly: true });
    expect(controller.config().cpuOnly).toBe(true);
    expect(controller.decide(MODEL, REQUEST).decision.plan.backend).toBe('cpu');
  });
});

describe('configPatchFromDeltas', () => {
  it('moves only the documented tunable fields, with the right types', () => {
    expect(
      configPatchFromDeltas([
        { field: 'cpuOnly', value: true },
        { field: 'gpuPreferred', value: false },
        { field: 'heterogeneityMargin', value: 0.1 },
        { field: 'transferSyncPenaltyMs', value: 8 },
      ]),
    ).toEqual({ cpuOnly: true, gpuPreferred: false, heterogeneityMargin: 0.1, transferSyncPenaltyMs: 8 });
  });

  it('regression: unknown fields and mistyped values are ignored, so a recommendation cannot reach allowRemote or a hook', () => {
    expect(
      configPatchFromDeltas([
        { field: 'allowRemote', value: true },
        { field: 'cpuOnly', value: 'yes' },
        { field: 'heterogeneityMargin', value: true },
        { field: 'onDecision', value: 1 },
      ]),
    ).toEqual({});
  });
});

describe('deviceStrategyOf', () => {
  it('names the strategy by the backend that ran', () => {
    const controller = createAdaptiveController(undefined, { hardwareOverride: GPU_HW });
    const gpu = controller.complete(controller.decide(MODEL, REQUEST), { measuredCostMs: 1, tokens: 1 });
    expect(deviceStrategyOf(gpu)).toBe('gpu-only');
    controller.configure({ cpuOnly: true });
    const cpu = controller.complete(controller.decide(MODEL, REQUEST), { measuredCostMs: 1, tokens: 1 });
    expect(deviceStrategyOf(cpu)).toBe('cpu-only');
  });

  it('registers exactly the two device strategies, both prevalidated', () => {
    expect(DEVICE_STRATEGIES.map((s) => s.id)).toEqual(['cpu-only', 'gpu-only']);
    expect(DEVICE_STRATEGIES.every((s) => s.validated)).toBe(true);
  });
});

describe('createControllerTuning', () => {
  const setup = () => {
    const controller = createAdaptiveController(undefined, { hardwareOverride: GPU_HW });
    const applied: string[] = [];
    const tuning = createControllerTuning(controller, {
      learner: { epsilon: 0, minSamples: 1, rng: () => 0.5 },
      onApplied: (r) => applied.push(r.reason),
    });
    /** One finished run of whatever the controller currently plans. */
    const run = (ms: number, tokens: number): ExecutionOutcome =>
      controller.complete(controller.decide(MODEL, REQUEST), { measuredCostMs: ms, tokens });
    return { controller, tuning, applied, run };
  };

  it('moves the controller to the measurably faster device, judged in ms per token', () => {
    const { controller, tuning, applied, run } = setup();
    expect(tuning.record(run(1000, 10))).toBeUndefined(); // gpu: 100 ms/token

    controller.configure({ cpuOnly: true });
    expect(tuning.record(run(100, 10))).toBeUndefined(); // cpu: 10 ms/token, already what ran

    controller.configure({ cpuOnly: false });
    const recommendation = tuning.record(run(1000, 10)); // gpu again: the learner now prefers cpu
    expect(recommendation?.strategy).toBe('cpu-only');
    expect(controller.config()).toMatchObject({ cpuOnly: true, gpuPreferred: false });
    expect(applied).toHaveLength(1);
    // regression: the cost is per generated token (10 ms), not the run's wall clock (100 ms).
    expect(applied[0]).toContain('10.0ms');
    expect(controller.decide(MODEL, REQUEST).decision.plan.backend).toBe('cpu');
  });

  it('regression: a run that produced no tokens teaches nothing', () => {
    const { tuning, run } = setup();
    expect(tuning.record(run(500, 0))).toBeUndefined();
    expect(tuning.learner.stats().observations).toBe(0);
  });

  it('stays suggestion-only: with learning disabled nothing is ever applied', () => {
    const { controller, tuning, run } = setup();
    tuning.learner.disable();
    tuning.record(run(1000, 10));
    expect(tuning.record(run(1000, 10))).toBeUndefined();
    expect(controller.config().cpuOnly).toBeUndefined();
  });
});
