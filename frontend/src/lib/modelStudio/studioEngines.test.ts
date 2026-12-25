import { describe, expect, it, vi } from 'vitest';
import type { TrainingWorkerFactory } from '@builderforce/model-studio';
import { initMambaProvider } from '@/lib/mamba-worker-client';
import { runEvermindBenchmark } from '@/lib/evermind-benchmark';
import { studioEngines } from './studioEngines';

const mambaEngineCtor = vi.fn();
vi.mock('@/lib/mamba-engine', () => ({
  MambaEngine: class {
    constructor(...args: unknown[]) {
      mambaEngineCtor(...args);
    }
  },
}));
vi.mock('@/lib/mamba-worker-client', () => ({ initMambaProvider: vi.fn(() => ({ kind: 'mamba-provider' })) }));
vi.mock('@/lib/evermind-benchmark', () => ({ runEvermindBenchmark: vi.fn(async () => ({ kind: 'bench-result' })) }));

describe('studioEngines', () => {
  it('keeps the host training worker', () => {
    const trainingWorker = vi.fn() as unknown as TrainingWorkerFactory;
    expect(studioEngines(trainingWorker).trainingWorker).toBe(trainingWorker);
  });

  it('regression: the Mamba engine is constructed in lib, one per project, only when first asked for', async () => {
    const engines = studioEngines(vi.fn() as unknown as TrainingWorkerFactory);
    expect(mambaEngineCtor).not.toHaveBeenCalled();
    await engines.mambaMemory(3);
    expect(mambaEngineCtor).toHaveBeenCalledWith('project-3', 3);
  });

  it('routes the model and benchmark engines through the frontend engines', async () => {
    const engines = studioEngines(vi.fn() as unknown as TrainingWorkerFactory);
    const config = { modelId: 'm' } as unknown as Parameters<typeof engines.mambaModel>[0];
    engines.mambaModel(config);
    expect(initMambaProvider).toHaveBeenCalledWith(config);
    const corpus = ['a'] as unknown as Parameters<typeof engines.benchmark>[0];
    const options = {} as Parameters<typeof engines.benchmark>[1];
    await engines.benchmark(corpus, options);
    expect(runEvermindBenchmark).toHaveBeenCalledWith(corpus, options);
  });
});
