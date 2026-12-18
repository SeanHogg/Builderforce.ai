/**
 * Mamba Web Worker client — the main-thread {@link ModelProvider} that proxies to
 * the engine running inside {@link ./mamba.worker}. Drop-in for
 * {@link MambaModelProvider}: same generate/stream/train/exportTrainedWeights
 * surface, but all GPU + CPU-heavy work happens off the main thread so the UI
 * never janks during generation (the article's Web Worker best practice).
 *
 * Worker creation is feature-detected and wrapped in try/catch: if the runtime
 * can't spawn the worker, the provider reports not-ready (with its failure reason)
 * rather than throwing — nothing breaks.
 */

import {
  MambaModelProvider,
  WEBGPU_UNAVAILABLE_REASON,
  type MambaProviderConfig,
  type ModelContext,
  type ModelProvider,
} from './model-provider';
import { recordedFailure } from './reportError';
import type {
  InitResult,
  TrainRequestOptions,
  WorkerRequest,
  WorkerRequestBody,
  WorkerResponse,
} from './mamba-worker-protocol';

/** True when this runtime can spawn a dedicated Web Worker. */
export function hasWorker(): boolean {
  return typeof Worker !== 'undefined';
}

/**
 * Report an engine initialisation failure, on the main thread. The engine itself (`model-provider`, which also runs
 * inside the worker) only records its reason; the reporter lives here so the worker bundle never pulls in the API
 * client graph. A browser without WebGPU is an expected not-ready, not a failure, so it is not reported.
 */
function reportMambaInitFailure(reason: string | null): void {
  if (!reason || reason === WEBGPU_UNAVAILABLE_REASON) return;
  recordedFailure('Initialising the on-device Mamba engine', undefined)(new Error(reason));
}

/** Injectable so tests can supply a fake Worker; prod uses the bundler URL form. */
export type WorkerFactory = () => Worker;

function defaultWorkerFactory(): Worker {
  // `new URL(..., import.meta.url)` is the statically-analysable form webpack 5 /
  // Turbopack (Next.js) compile into a separate worker bundle. The `typeof window`
  // guard is constant-folded to false on server layers, so an edge compile that
  // reaches this module never emits webpack's unguarded `document.baseURI` worker
  // runtime into the shared edge chunk (the 2026-10-21 `/docs` build failure).
  if (typeof window !== 'undefined') {
    return new Worker(new URL('./mamba.worker.ts', import.meta.url), { type: 'module' });
  }
  throw new Error('The mamba worker runs only in a browser.');
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onToken?: (token: string) => void;
  onEpoch?: (epoch: number, loss: number) => void;
}

export class MambaWorkerProvider implements ModelProvider {
  readonly id = 'mamba-worker';
  readonly name = 'Mamba (On-Device WebGPU · Worker)';
  readonly isLocal = true;

  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private _ready = false;
  private _failureReason: string | null = null;
  private readonly config: MambaProviderConfig;
  private readonly workerFactory: WorkerFactory;

  constructor(config: MambaProviderConfig = {}, workerFactory: WorkerFactory = defaultWorkerFactory) {
    this.config = config;
    this.workerFactory = workerFactory;
  }

  async init(): Promise<void> {
    if (this._ready) return;
    this._failureReason = null;

    try {
      // The factory throws when the runtime can't spawn a worker (e.g. `Worker`
      // undefined, or the bundler couldn't emit the worker chunk). That's a
      // graceful not-ready, not a crash — the cascade falls to the next tier.
      this.worker = this.workerFactory();
      this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.onMessage(e.data);
      this.worker.onerror = (e) => this.failAll(new Error(e.message || 'Mamba worker crashed'));
    } catch (err) {
      this._failureReason = err instanceof Error ? err.message : String(err);
      this.worker = null;
      return;
    }

    try {
      const result = (await this.send({ type: 'init', config: this.config })) as InitResult;
      this._ready = result.ready;
      this._failureReason = result.failureReason;
      // The worker's engine hands its failure reason back instead of reporting it; this is where it is reported.
      if (!result.ready) reportMambaInitFailure(result.failureReason);
    } catch (err) {
      // The worker failed to load or crashed before answering `init`: report it here, the same as a not-ready answer.
      this._failureReason = err instanceof Error ? err.message : String(err);
      this._ready = false;
      reportMambaInitFailure(this._failureReason);
    }
  }

  isReady(): boolean {
    return this._ready && this.worker !== null;
  }

  failureReason(): string | null {
    return this._failureReason;
  }

  async generate(input: string, context?: ModelContext): Promise<string> {
    if (!this.isReady()) {
      return `[Mamba worker not ready${this._failureReason ? `: ${this._failureReason}` : ''}]`;
    }
    return (await this.send({ type: 'generate', input, context })) as string;
  }

  async stream(
    input: string,
    context?: ModelContext,
    onToken?: (token: string) => void,
  ): Promise<string> {
    if (!this.isReady()) {
      return this.generate(input, context);
    }
    return (await this.send({ type: 'stream', input, context }, { onToken })) as string;
  }

  async train(
    corpus: string,
    options?: TrainRequestOptions & { onEpochEnd?: (epoch: number, loss: number) => void },
  ): Promise<number[]> {
    if (!this.isReady()) {
      throw new Error(
        this._failureReason
          ? `[MambaWorkerProvider] not ready: ${this._failureReason}`
          : '[MambaWorkerProvider] not ready — call init() first',
      );
    }
    const { onEpochEnd, ...rest } = options ?? {};
    return (await this.send(
      { type: 'train', corpus, options: rest },
      { onEpoch: onEpochEnd },
    )) as number[];
  }

  async exportTrainedWeights(opts?: { fp16?: boolean }): Promise<ArrayBuffer> {
    if (!this.isReady()) throw new Error('[MambaWorkerProvider] not ready — call init() first');
    return (await this.send({ type: 'export', opts })) as ArrayBuffer;
  }

  dispose(): void {
    if (this.worker) {
      // Best-effort graceful teardown, then hard-terminate.
      try {
        this.worker.postMessage({ id: this.nextId++, type: 'dispose' } satisfies WorkerRequest);
      } catch {
        /* worker may already be dead */
      }
      this.worker.terminate();
    }
    this.failAll(new Error('Provider disposed'));
    this.worker = null;
    this._ready = false;
    this._failureReason = null;
  }

  // -------------------------------------------------------------------------

  private send(
    req: WorkerRequestBody,
    handlers: { onToken?: (t: string) => void; onEpoch?: (e: number, l: number) => void } = {},
  ): Promise<unknown> {
    if (!this.worker) return Promise.reject(new Error('Worker not started'));
    const id = this.nextId++;
    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onToken: handlers.onToken, onEpoch: handlers.onEpoch });
      this.worker!.postMessage({ ...req, id } as WorkerRequest);
    });
  }

  private onMessage(msg: WorkerResponse): void {
    const entry = this.pending.get(msg.id);
    if (!entry) return;
    switch (msg.type) {
      case 'token':
        entry.onToken?.(msg.token);
        break;
      case 'epoch':
        entry.onEpoch?.(msg.epoch, msg.loss);
        break;
      case 'result':
        this.pending.delete(msg.id);
        entry.resolve(msg.value);
        break;
      case 'error':
        this.pending.delete(msg.id);
        entry.reject(new Error(msg.message));
        break;
    }
  }

  private failAll(err: Error): void {
    for (const [, entry] of this.pending) entry.reject(err);
    this.pending.clear();
  }
}

export type { MambaProviderConfig };

/** Either Mamba engine — the off-main-thread worker or the in-page fallback. Both
 *  expose the same init / train / export / failureReason / dispose surface. */
export type MambaTrainingProvider = MambaWorkerProvider | MambaModelProvider;

/**
 * The ONE place a caller gets an initialised Mamba engine. Prefers the worker so
 * generation and training never jank the UI; falls back to the in-page provider when
 * the runtime can't spawn a worker or the worker fails to come up. The returned
 * provider may still be not-ready (e.g. no WebGPU) — callers check `isReady()` and
 * surface `failureReason()`.
 */
export async function initMambaProvider(
  config: MambaProviderConfig,
  workerFactory: WorkerFactory = defaultWorkerFactory,
): Promise<MambaTrainingProvider> {
  let workerReason: string | null = null;
  if (hasWorker()) {
    const worker = new MambaWorkerProvider(config, workerFactory);
    await worker.init();
    if (worker.isReady()) return worker;
    workerReason = worker.failureReason();
    console.warn('[mamba] worker unavailable, training in-page:', workerReason);
    worker.dispose();
  }
  const inPage = new MambaModelProvider(config);
  await inPage.init();
  // The in-page engine records its reason without reporting it; report it here unless the worker already
  // reported the same cause, so one failure is one report.
  if (!inPage.isReady() && inPage.failureReason() !== workerReason) reportMambaInitFailure(inPage.failureReason());
  return inPage;
}
