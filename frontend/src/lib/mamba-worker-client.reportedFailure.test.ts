import { afterEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('./reportError', () => ({
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => {
    report(what, caught);
    return fallback;
  },
}));

import { MambaWorkerProvider, initMambaProvider } from './mamba-worker-client';
import { WEBGPU_UNAVAILABLE_REASON } from './model-provider';
import type { WorkerRequest, WorkerResponse } from './mamba-worker-protocol';

/** A worker whose engine comes up NOT ready with `failureReason`, the way `mamba.worker.ts` answers `init`. */
class NotReadyWorker {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;

  constructor(private readonly failureReason: string | null) {}

  postMessage(req: WorkerRequest): void {
    queueMicrotask(() => {
      const value = req.type === 'init' ? { ready: false, failureReason: this.failureReason } : null;
      this.onmessage?.({ data: { id: req.id, type: 'result', value } } as MessageEvent<WorkerResponse>);
    });
  }

  terminate(): void {}
}

/** A worker whose script never loads: the first message is answered by `onerror`, the way a failed worker chunk behaves. */
class FailedLoadWorker {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;

  postMessage(): void {
    queueMicrotask(() => this.onerror?.({ message: 'worker script failed to load' }));
  }

  terminate(): void {}
}

describe('mamba worker client: the engine failure is reported on the main thread', () => {
  afterEach(() => {
    report.mockClear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('regression: the worker\'s init failure reason is reported once, and kept for the UI', async () => {
    const provider = new MambaWorkerProvider({}, () => new NotReadyWorker('GPU adapter request failed') as unknown as Worker);
    await provider.init();

    expect(provider.isReady()).toBe(false);
    expect(provider.failureReason()).toBe('GPU adapter request failed');
    expect(report).toHaveBeenCalledTimes(1);
    const [, caught] = report.mock.calls[0]!;
    expect((caught as Error).message).toBe('GPU adapter request failed');
  });

  it('regression: a worker that fails to load (the init send rejects) is reported once, and kept for the UI', async () => {
    const provider = new MambaWorkerProvider({}, () => new FailedLoadWorker() as unknown as Worker);
    await provider.init();

    expect(provider.isReady()).toBe(false);
    expect(provider.failureReason()).toBe('worker script failed to load');
    expect(report).toHaveBeenCalledTimes(1);
    const [, caught] = report.mock.calls[0]!;
    expect((caught as Error).message).toBe('worker script failed to load');
  });

  it('does not report a browser without WebGPU (an expected not-ready)', async () => {
    const provider = new MambaWorkerProvider({}, () => new NotReadyWorker(WEBGPU_UNAVAILABLE_REASON) as unknown as Worker);
    await provider.init();

    expect(provider.failureReason()).toBe(WEBGPU_UNAVAILABLE_REASON);
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: initMambaProvider reports one failure when the worker fails and the in-page fallback is not ready', async () => {
    vi.stubGlobal('Worker', class {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // The test runtime has no WebGPU, so the in-page engine's reason is the expected not-ready and adds no report.
    await initMambaProvider({}, () => new NotReadyWorker('GPU adapter request failed') as unknown as Worker);

    expect(report).toHaveBeenCalledTimes(1);
  });
});
