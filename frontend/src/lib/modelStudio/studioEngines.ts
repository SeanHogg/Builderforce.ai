/**
 * The engines every Model Studio host shares (MAINT-G042): the trainer worker is the host's, the
 * Mamba memory, Mamba model and benchmark engines are the frontend's. Engine construction lives
 * here in `lib/`, not in a component, so the presentation layer only wires the result
 * (`check-frontend-architecture.mjs` › presentation engine construction).
 */
import type { StudioEngines, StudioLocalEvaluator, TrainingWorkerFactory } from '@builderforce/model-studio';
import { runEvermindBenchmark } from '@/lib/evermind-benchmark';
import { initMambaProvider } from '@/lib/mamba-worker-client';

/** The engines a host does not vary, around the host's own training worker. */
export function studioEngines(
  trainingWorker: TrainingWorkerFactory,
  runContainerTraining?: StudioEngines['runContainerTraining'],
  localEvaluator?: StudioLocalEvaluator,
): StudioEngines {
  return {
    trainingWorker,
    ...(runContainerTraining ? { runContainerTraining } : {}),
    // Only a host with a native engine (the VS Code extension) supplies one; everywhere else the
    // Studio's localized "local evaluation is not supported here" path stands.
    ...(localEvaluator ? { localEvaluator } : {}),
    // One engine per project, loaded on first use so the WebGPU engine stays out of the page's first load.
    mambaMemory: async (projectId) => {
      const { MambaEngine } = await import('@/lib/mamba-engine');
      return new MambaEngine(`project-${projectId}`, projectId);
    },
    mambaModel: (config) => initMambaProvider(config),
    benchmark: (corpus, options) => runEvermindBenchmark(corpus, options),
  };
}
