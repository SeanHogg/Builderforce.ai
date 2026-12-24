import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Studio client the trainer is handed (it no longer imports a host API module).
const api = vi.hoisted(() => ({
  downloadDataset: vi.fn(),
  uploadJobArtifact: vi.fn(),
  updateTrainingJob: vi.fn(),
  streamTrainingLogs: vi.fn(),
}));

import { createBrowserLoRATrainer, type BrowserLoRATrainerOptions } from './browserLoRATrainer';
import type { BrowserMergedArtifact, TrainingParams, TrainingWorkerRequest, TrainingWorkerResponse, TrainRunMetrics } from './protocol';

/**
 * The trainer client's job reporting, against a SCRIPTED worker (no engine): what it sends
 * on completed, failed and cancelled, and that the artifact goes up as the job's files.
 */

const MEASURED: TrainRunMetrics = { steps: 4, epochs: 2, tokens: 96, tokensPerSec: 48, wallMs: 2000, peakMemoryBytes: 4096, finalLoss: 1.25, cancelled: false };
const PARAMS: TrainingParams = {
  epochs: 2, batchSize: 1, learningRate: 1e-3, gradientAccumulationSteps: 1, precision: 'float16',
  loraConfig: { rank: 2, alpha: 4, targetModules: ['embed_tokens'] }, method: 'full',
};
const ARTIFACT: BrowserMergedArtifact = {
  rung: 'full', format: 'evermind', filename: 'm-full.evermind', trainableParams: 10, baseParams: 10,
  evermindPackage: new Uint8Array([69, 86, 77, 49]).buffer, tokenizer: { vocab: { a: 0 }, merges: [] },
};

type Script = (request: TrainingWorkerRequest, reply: (message: TrainingWorkerResponse) => void) => void;

class ScriptedWorker {
  onmessage: ((event: { data: TrainingWorkerResponse }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  constructor(private readonly script: Script) {}
  postMessage(message: TrainingWorkerRequest): void {
    setTimeout(() => this.script(message, (data) => { if (!this.terminated) setTimeout(() => this.onmessage?.({ data }), 0); }), 0);
  }
  terminate(): void { this.terminated = true; }
}

function trainer(script: Script, overrides: Partial<BrowserLoRATrainerOptions> = {}) {
  const logs: string[] = [];
  const created = createBrowserLoRATrainer({
    modelId: 'evermind-test', jobId: 'job-9', dataMode: 'workspace', client: api,
    onLog: (m) => logs.push(m), onStep: () => {}, onEpochEnd: () => {}, onComplete: () => {}, onError: () => {},
    workerFactory: () => new ScriptedWorker(script) as unknown as Worker,
    ...overrides,
  });
  return { trainer: created, logs };
}

const ready = (request: TrainingWorkerRequest, reply: (m: TrainingWorkerResponse) => void) => {
  if (request.type === 'init') { reply({ type: 'ready', device: 'webgpu', detail: 'Test Adapter (dawn)' }); return true; }
  return false;
};

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.streamTrainingLogs.mockResolvedValue(undefined);
  api.updateTrainingJob.mockResolvedValue(undefined);
  api.uploadJobArtifact.mockResolvedValue({ artifactId: 'art-1', artifact: {}, r2Key: 'artifacts/job-9/model.evermind' });
});

describe('browser trainer job reporting', () => {
  it('regression: uploads the artifact as the job files, then PUTs completed with the measured metrics and no r2ArtifactKey', async () => {
    const onComplete = vi.fn();
    const { trainer: run } = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') reply({ type: 'artifact', artifact: ARTIFACT, metrics: MEASURED });
    }, { onComplete });
    await run.init();
    await run.train(PARAMS, ['some text']);

    expect(api.uploadJobArtifact).toHaveBeenCalledWith('job-9', { model: ARTIFACT.evermindPackage, tokenizer: ARTIFACT.tokenizer });
    const completed = api.updateTrainingJob.mock.calls.find(([, body]) => body.status === 'completed');
    expect(completed?.[1]).toEqual({
      status: 'completed', currentEpoch: 2,
      metrics: { cancelled: false, device: 'Test Adapter (dawn)', steps: 4, epochs: 2, tokens: 96, tokensPerSec: 48, wallMs: 2000, peakMemoryBytes: 4096, finalLoss: 1.25 },
    });
    expect(completed?.[1]).not.toHaveProperty('r2ArtifactKey');
    expect(onComplete).toHaveBeenCalledWith('artifacts/job-9/model.evermind', 'art-1');
  });

  it('regression: completion hands back the stored artifact id so the job can name its output_artifact_id', async () => {
    const onComplete = vi.fn();
    const { trainer: run } = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') reply({ type: 'artifact', artifact: ARTIFACT, metrics: MEASURED });
    }, { onComplete });
    await run.init();
    await run.train(PARAMS, ['some text']);
    expect(onComplete.mock.calls.at(-1)?.[1]).toBe('art-1');
  });

  it('PUTs failed with the error and what was measured before it', async () => {
    const { trainer: run } = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') reply({ type: 'error', message: 'device lost', metrics: { ...MEASURED, epochs: 1 } });
    });
    await run.init();
    await expect(run.train(PARAMS, ['some text'])).rejects.toThrow(/device lost/);
    expect(api.updateTrainingJob).toHaveBeenCalledWith('job-9', {
      status: 'failed', errorMessage: 'device lost',
      metrics: expect.objectContaining({ cancelled: false, device: 'Test Adapter (dawn)', epochs: 1, steps: 4 }),
    });
    expect(api.uploadJobArtifact).not.toHaveBeenCalled();
  });

  it('regression: cancel now PUTs cancelled with the metrics the worker measured', async () => {
    let run!: ReturnType<typeof createBrowserLoRATrainer>;
    const made = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') setTimeout(() => run.cancel(), 0);
      if (request.type === 'cancel') reply({ type: 'cancelled', metrics: { ...MEASURED, cancelled: true } });
    });
    run = made.trainer;
    await run.init();
    await run.train(PARAMS, ['some text']);
    expect(api.updateTrainingJob).toHaveBeenCalledWith('job-9', {
      status: 'cancelled',
      metrics: expect.objectContaining({ cancelled: true, device: 'Test Adapter (dawn)', steps: 4, wallMs: 2000 }),
    });
    expect(api.uploadJobArtifact).not.toHaveBeenCalled();
  });

  it('a cancel PUT that fails is reported in the log, not swallowed', async () => {
    api.updateTrainingJob.mockRejectedValue(new Error('job store down'));
    let run!: ReturnType<typeof createBrowserLoRATrainer>;
    const made = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') setTimeout(() => run.cancel(), 0);
      if (request.type === 'cancel') reply({ type: 'cancelled' });
    });
    run = made.trainer;
    await run.init();
    await expect(run.train(PARAMS, ['some text'])).resolves.toBeUndefined();
    expect(made.logs.join('\n')).toMatch(/Could not record the cancelled state of training job job-9: job store down/);
  });

  it('cpt reads CorpusRow lines from the dataset and reports skipped lines', async () => {
    api.downloadDataset.mockResolvedValue('{"text":"corpus page one"}\n{"instruction":"not corpus","output":"x"}\n');
    const seen: string[][] = [];
    const { trainer: run, logs } = trainer((request, reply) => {
      if (ready(request, reply)) return;
      if (request.type === 'train') {
        seen.push(request.request.examples);
        reply({ type: 'artifact', artifact: { ...ARTIFACT, rung: 'cpt' }, metrics: MEASURED });
      }
    }, { datasetId: 'ds-1' });
    await run.init();
    await run.train({ ...PARAMS, method: 'cpt' }, []);
    expect(seen).toEqual([['corpus page one']]);
    expect(logs.join('\n')).toMatch(/Skipped 1 dataset line/);
  });
});
