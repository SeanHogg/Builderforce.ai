/**
 * Browser LoRA training — the interaction-thread client of the training
 * worker (PRD 22 §3.2, PRD 31 §W9 phase 7). The fine-tune itself — tokenizer,
 * model, forward/backward/AdamW on the `@webdit/torch` engine, artifact
 * packaging — runs in {@link ./training.worker}. This side only resolves the
 * corpus, relays events and does the workspace I/O (dataset download, job
 * updates, artifact upload), which is network-bound and goes through the
 * injected Studio client.
 *
 * Lifecycle (§3.3): one worker per run. It is terminated when the run
 * completes, fails or is cancelled, and on `dispose()` (panel unmount); the
 * worker destroys its GPU device before it acknowledges a stop. After a stop
 * no callback fires and nothing is uploaded, whatever the worker still sends.
 *
 * The worker is created ONLY through the host's `workerFactory` (MAINT-G042): the
 * web passes `createTrainingWorker`, the VS Code webview its `blob:` resource wrapper.
 */

import type { ModelStudioClient } from '../client';
import type { TrainingJob, TrainingLog } from '../types';
import type { TrainingWorkerFactory } from '../host/engines';
import { StudioError, studioErrorFrom } from '../studioError';
import { trainingTextsFromJsonl } from './browserRungs';
import { deviceLabel, jobMetrics } from './trainMetrics';
import {
  transferablesOf,
  type BrowserTrainedArtifact,
  type TrainRunMetrics,
  type EngineTrainingRequest,
  type TokenizerSpec,
  type TrainingDataMode,
  type TrainingDevice,
  type TrainingParams,
  type TrainingProgress,
  type TrainingStep,
  type TrainingWorkerRequest,
  type TrainingWorkerResponse,
} from './protocol';

/** The workspace calls a run makes. */
export type BrowserLoRATrainerClient = Pick<ModelStudioClient, 'downloadDataset' | 'streamTrainingLogs' | 'updateTrainingJob' | 'uploadJobArtifact'>;

export interface BrowserLoRATrainerOptions {
  modelId: string;
  jobId?: string;
  datasetId?: string;
  /** Local-only mode performs no dataset download, log stream, job update, or artifact upload. */
  dataMode?: TrainingDataMode;
  /** Optional portable Evermind base checkpoint. When omitted a deterministic browser base is created. */
  baseCheckpoint?: ArrayBuffer;
  /** Tokenizer paired with baseCheckpoint. A corpus tokenizer is learned when no checkpoint is supplied. */
  tokenizerSpec?: TokenizerSpec;
  modelConfig?: EngineTrainingRequest['modelConfig'];
  /** The Studio client the workspace I/O goes through. */
  client: BrowserLoRATrainerClient;
  onLog: (message: string) => void;
  onStep: (step: TrainingStep) => void;
  onEpochEnd: (epoch: number, avgLoss: number) => void;
  /** The device the WORKER acquired (its own WebGPU device, or the CPU reference). */
  onReady?: (device: TrainingDevice, detail: string) => void;
  onProgress?: (progress: TrainingProgress) => void;
  onArtifact?: (artifact: BrowserTrainedArtifact) => void;
  /** `artifactId` is the stored artifact (`output_artifact_id`) when the run had a job; absent for a local-only run. */
  onComplete: (artifactKey: string, artifactId?: string) => void;
  onError: (error: Error) => void;
  /** The host's worker construction (`engines.trainingWorker`). */
  workerFactory: TrainingWorkerFactory;
}

export interface BrowserLoRATraining {
  /** Spawn the worker and acquire its engine backend (WebGPU, else CPU). */
  init(): Promise<void>;
  /** Run one fine-tune. Resolves after `onComplete`, or silently when stopped. */
  train(params: TrainingParams, localExamples: string[]): Promise<void>;
  /** Stop at the next sequence; the worker releases the GPU, then is terminated. */
  cancel(): void;
  /** Panel unmount: stop as `cancel` does, silently. */
  dispose(): void;
}

/** How long a stopped worker gets to release its GPU before it is terminated anyway. */
const STOP_GRACE_MS = 2000;

type Terminal = Extract<TrainingWorkerResponse, { type: 'ready' | 'artifact' | 'cancelled' | 'error' | 'closed' }>;

const asError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

class BrowserLoRATrainer implements BrowserLoRATraining {
  private worker: Worker | null = null;
  private ready = false;
  /** Set by cancel()/dispose(): from then on nothing is reported, uploaded or completed. */
  private stopRequested = false;
  private settle: ((message: Terminal) => void) | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private onEpoch: ((step: TrainingStep) => void) | null = null;
  /** The `device` metric: the WebGPU adapter the worker acquired, or `cpu`. */
  private device: string | undefined;

  constructor(private readonly options: BrowserLoRATrainerOptions) {}

  async init(): Promise<void> {
    this.shutdown();
    this.stopRequested = false;
    this.options.onLog('Initialising exact-gradient browser LoRA engine…');
    const worker = this.options.workerFactory();
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<TrainingWorkerResponse>) => this.receive(event.data);
    worker.onerror = (event: ErrorEvent) => this.finish({ type: 'error', message: event.message || 'The training worker failed.' });
    const reply = await this.request({ type: 'init' });
    if (this.stopRequested) return;
    if (reply.type !== 'ready') {
      this.shutdown();
      throw new Error(reply.type === 'error' ? reply.message : 'The training worker did not start.');
    }
    this.ready = true;
    this.device = deviceLabel(reply.device, reply.detail);
    this.options.onReady?.(reply.device, reply.detail);
    this.options.onLog(reply.device === 'webgpu'
      ? `Browser LoRA ready (engine autograd on WebGPU — ${reply.detail}; training runs in a worker).`
      : 'Browser LoRA ready (engine autograd on the CPU reference; training runs in a worker).');
  }

  async train(params: TrainingParams, localExamples: string[]): Promise<void> {
    if (this.stopRequested) return;
    if (!this.ready || !this.worker) throw new Error('Trainer not initialised. Call init() first.');
    const { options } = this;
    const { client } = options;
    const mode = options.dataMode ?? 'workspace';
    const jobId = mode === 'workspace' ? options.jobId : undefined;
    let jobUpdates: Promise<void> = Promise.resolve();
    let jobFailure = null as Error | null; // assigned from the update chain, so not narrowed to null here
    this.onEpoch = (step) => {
      options.onStep(step);
      options.onEpochEnd(step.epoch, step.loss);
      if (!jobId) return;
      jobUpdates = jobUpdates
        .then(() => client.updateTrainingJob(jobId, { status: 'running', currentEpoch: step.epoch, currentLoss: step.loss }))
        .then(() => undefined, (error: unknown) => {
          if (jobFailure) return;
          jobFailure = asError(error);
          this.stop(); // the job record can no longer follow the run: end it now, then fail with this error
        });
    };
    /** What the worker measured, once its terminal reply is in. */
    let measured: TrainRunMetrics | undefined;
    /**
     * A terminal job update the run cannot otherwise act on (cancelled / failed): best
     * effort, and a failure is REPORTED through the log, never dropped.
     */
    const recordTerminal = async (status: Extract<TrainingJob['status'], 'cancelled' | 'failed'>, errorMessage?: string) => {
      if (!jobId) return;
      const metrics = jobMetrics(measured, this.device, status === 'cancelled');
      await client.updateTrainingJob(jobId, { status, metrics, ...(errorMessage !== undefined ? { errorMessage } : {}) }).then(
        () => undefined,
        (error: unknown) => options.onLog(`Could not record the ${status} state of training job ${jobId}: ${asError(error).message}`),
      );
    };
    try {
      let examples = localExamples.map((item) => item.trim()).filter(Boolean);
      if (mode === 'workspace' && options.datasetId) {
        options.onLog(`Fetching workspace dataset ${options.datasetId}…`);
        const parsed = trainingTextsFromJsonl(await client.downloadDataset(options.datasetId), params.method);
        if (this.stopRequested) { await recordTerminal('cancelled'); return; }
        if (parsed.errors.length > 0) {
          const first = parsed.errors[0]!;
          options.onLog(`Skipped ${parsed.errors.length} dataset line(s) that are not ${params.method ?? 'lora'} rows (line ${first.line}: ${first.reason}).`);
        }
        examples = parsed.texts;
      }
      if (examples.length === 0) throw new StudioError('noTrainingText');
      if (jobId) {
        client.streamTrainingLogs(jobId, (log: TrainingLog) => {
          if (log.message && !this.stopRequested) options.onLog(`[server] ${log.message}`);
        }).catch((error: unknown) => {
          if (!this.stopRequested) options.onLog(`Server log stream unavailable: ${asError(error).message}`);
        });
      }
      // A copy: the transfer detaches it, and the caller keeps its checkpoint for the next run.
      const reply = await this.request({
        type: 'train',
        request: { modelId: options.modelId, params, examples, baseCheckpoint: options.baseCheckpoint?.slice(0), tokenizerSpec: options.tokenizerSpec, modelConfig: options.modelConfig },
      });
      if (reply.type === 'artifact' || reply.type === 'cancelled' || reply.type === 'error') measured = reply.metrics;
      await jobUpdates;
      if (jobFailure) throw jobFailure;
      // A stop wins over anything the worker sent after it — even a finished artifact.
      if (this.stopRequested || reply.type === 'cancelled' || reply.type === 'closed') {
        await recordTerminal('cancelled');
        return;
      }
      if (reply.type === 'error') throw studioErrorFrom(reply);
      if (reply.type !== 'artifact') throw new Error(`Unexpected training worker reply: ${reply.type}`);
      this.shutdown(); // the run is over and the worker already released its device
      const { artifact } = reply;
      options.onArtifact?.(artifact);
      let artifactKey = `local://${artifact.filename}`;
      let artifactId: string | undefined;
      if (jobId) {
        const result = await client.uploadJobArtifact(jobId, { model: artifact.evermindPackage, tokenizer: artifact.tokenizer });
        artifactKey = result.r2Key;
        artifactId = result.artifactId;
        await client.updateTrainingJob(jobId, { status: 'completed', currentEpoch: params.epochs, metrics: jobMetrics(measured, this.device, false) });
      }
      if (this.stopRequested) return;
      options.onLog(`${artifact.rung === 'lora' ? 'LoRA adapter' : 'Trained model'} ready: ${artifactKey}`);
      options.onComplete(artifactKey, artifactId);
    } catch (error) {
      const err = asError(error);
      if (this.stopRequested) {
        await recordTerminal('cancelled');
        return;
      }
      await recordTerminal('failed', err.message);
      options.onError(err);
      throw err;
    } finally {
      this.onEpoch = null;
      // A stop in flight ends with the worker's acknowledgement (after it released the
      // device) or the grace timer; anything else ends the worker now.
      if (!this.stopTimer) this.shutdown();
    }
  }

  cancel(): void {
    if (this.stopRequested) return;
    this.options.onLog('Training stop requested…');
    this.stopRequested = true;
    this.stop();
  }

  dispose(): void {
    this.stopRequested = true;
    this.stop();
  }

  /** Ask the worker to stop and release its device; terminate it if it does not answer in time. */
  private stop(): void {
    this.ready = false;
    if (!this.worker) {
      this.shutdown();
      return;
    }
    if (this.stopTimer) return;
    this.worker.postMessage({ type: 'cancel' } satisfies TrainingWorkerRequest);
    this.stopTimer = setTimeout(() => this.shutdown(), STOP_GRACE_MS);
  }

  private request(message: TrainingWorkerRequest): Promise<Terminal> {
    // No worker (already stopped and terminated): nothing will ever answer.
    if (!this.worker) return Promise.resolve({ type: 'closed' });
    return new Promise((resolve) => {
      this.settle = resolve;
      this.worker!.postMessage(message, transferablesOf(message));
    });
  }

  private receive(message: TrainingWorkerResponse): void {
    switch (message.type) {
      case 'log': if (!this.stopRequested) this.options.onLog(message.message); return;
      case 'progress': if (!this.stopRequested) this.options.onProgress?.(message.progress); return;
      case 'epoch': if (!this.stopRequested) this.onEpoch?.(message.step); return;
      default: this.finish(message);
    }
  }

  /** Hand a terminal reply to whoever awaits it; a stop acknowledged with nobody waiting ends the worker. */
  private finish(message: Terminal): void {
    const settle = this.settle;
    this.settle = null;
    settle?.(message);
    const stopAcknowledged = this.stopTimer !== null && message.type !== 'ready';
    if (stopAcknowledged || (!settle && (message.type === 'closed' || message.type === 'cancelled' || message.type === 'error'))) this.shutdown();
  }

  /** Terminate the worker (idempotent) and release anyone still waiting on it. */
  private shutdown(): void {
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = null;
    this.ready = false;
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    }
    const settle = this.settle;
    this.settle = null;
    settle?.({ type: 'closed' });
  }
}

/** The one construction point for browser LoRA training (presentation never `new`s an engine). */
export function createBrowserLoRATrainer(options: BrowserLoRATrainerOptions): BrowserLoRATraining {
  return new BrowserLoRATrainer(options);
}
