import { afterEach, describe, expect, it, vi } from 'vitest';
import { runContainerTraining } from './containerTraining';

const example = { instruction: 'What changes?', input: 'a', output: 'b' };
const request = { train: [example], eval: [{ ...example, input: 'c' }], epochs: 1 };
const measured = { latencyMs: 1, loadMs: 3, tokensPerSec: 4, rougeL: 0.5 };
const training = { steps: 1, finalLoss: 0.5, epochs: 1, tokens: 8, tokensPerSec: 16, wallMs: 500, cancelled: false };
const result = {
  base: new ArrayBuffer(3), model: new ArrayBuffer(2), adapter: new ArrayBuffer(1),
  report: {
    version: 1, device: 'cpu', trainRows: 1, evalRows: 1, baseKind: 'imported',
    trainableParams: 8, baseParams: 42, rank: 4, alpha: 8, learningRate: 0.005, seed: null, adapterSeed: 42,
    training, baseline: measured, retrieval: measured, candidate: measured,
  },
};

class WorkerStub {
  constructor(readonly url: string) {}
  postMessage = vi.fn();
  terminate = vi.fn();
  onmessage?: (event: { data: unknown }) => void;
  onmessageerror?: () => void;
  onerror?: (event: { preventDefault(): void }) => void;
}

function setup() {
  const workers: WorkerStub[] = [];
  vi.stubGlobal('Worker', class extends WorkerStub {
    constructor(url: string) {
      super(url);
      workers.push(this);
    }
  });
  return { workers, controller: new AbortController() };
}

async function rejectsResult(value: unknown) {
  const { workers, controller } = setup();
  const pending = runContainerTraining(request, new ArrayBuffer(4), controller.signal);
  workers[0].onmessage?.({ data: { type: 'result', result: value } });
  await expect(pending).rejects.toThrow('containerTrainingFailed');
  expect(workers[0].terminate).toHaveBeenCalledOnce();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('local WebContainer training', () => {
  it('regression: a pending browser measurement cannot delay training or leave a sampling timer', async () => {
    vi.useFakeTimers();
    const { workers, controller } = setup();
    const measure = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('crossOriginIsolated', true);
    vi.stubGlobal('performance', { now: () => 0, measureUserAgentSpecificMemory: measure });
    const pending = runContainerTraining(request, new ArrayBuffer(4), controller.signal);
    expect(workers[0].postMessage).toHaveBeenCalledWith(expect.objectContaining({ notifyEpoch: true }));
    expect(vi.getTimerCount()).toBe(1); // Only the existing training deadline.
    vi.advanceTimersByTime(60_000);
    workers[0].onmessage?.({ data: { type: 'epoch' } });
    workers[0].onmessage?.({ data: { type: 'result', result } });
    await expect(pending).resolves.toBe(result);
    expect(measure).toHaveBeenCalledOnce();
    expect(result.report).not.toHaveProperty('sampledPeakAgentBytes');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: a fresh worker receives only the data fields and checkpoint, never project code or metadata', async () => {
    const { workers, controller } = setup();
    const bytes = new ArrayBuffer(4);
    const wide = { ...request, script: 'untrusted', train: [{ ...example, path: '/private', group: 'project' }] };
    for (let i = 0; i < 2; i++) {
      const pending = runContainerTraining(wide, bytes, controller.signal);
      const worker = workers[i];
      expect(worker.url).toBe('/workers/model-training.js');
      expect(worker.postMessage).toHaveBeenCalledWith({ request, base: bytes });
      worker.onmessage?.({ data: { type: 'result', result } });
      await expect(pending).resolves.toBe(result);
      expect(worker.terminate).toHaveBeenCalledOnce();
    }
    expect(workers).toHaveLength(2);
  });

  it('regression: Synapse uses its resource worker under the same validation and cancellation rules', async () => {
    const { workers, controller } = setup();
    const local = new WorkerStub('local');
    const pending = runContainerTraining(request, new ArrayBuffer(4), controller.signal, () => local as unknown as Worker);
    expect(workers).toHaveLength(0);
    expect(local.postMessage).toHaveBeenCalledOnce();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(local.terminate).toHaveBeenCalledOnce();
  });

  it('regression: a seeded report may omit memory measurements and score zero', async () => {
    const { workers, controller } = setup();
    const pending = runContainerTraining(request, undefined, controller.signal);
    const report = { ...result.report, baseKind: 'seeded', seed: 0, candidate: { ...measured, rougeL: 0 } };
    workers[0].onmessage?.({ data: { type: 'result', result: { ...result, report } } });
    await expect(pending).resolves.toMatchObject({ report });
  });

  it('regression: reject impossible or missing model metadata and incomplete training runs', async () => {
    for (const fields of [
      { sampledPeakAgentBytes: 0 }, { sampledPeakAgentBytes: NaN }, { sampledPeakAgentBytes: 1.5 },
      { version: 2 }, { device: 'webgpu' }, { baseKind: 'seeded' }, { seed: 1 },
      { adapterSeed: -1 }, { adapterSeed: 2 ** 32 }, { trainRows: 0 }, { evalRows: 2 },
      { trainableParams: undefined }, { trainableParams: -1 }, { trainableParams: 0.5 },
      { baseParams: 0 }, { baseParams: 2 ** 55 }, { rank: -1 }, { alpha: 0 }, { learningRate: Infinity },
      { training: null }, { training: { ...training, cancelled: true } },
      { training: { ...training, steps: 1.5 } }, { training: { ...training, epochs: 2 } },
      { training: { ...training, tokens: 0 } }, { training: { ...training, tokensPerSec: 0 } },
      { training: { ...training, finalLoss: -1 } }, { training: { ...training, finalLoss: NaN } },
      { training: { ...training, wallMs: null } }, { training: { ...training, peakMemoryBytes: 1.5 } },
    ]) await rejectsResult({ ...result, report: { ...result.report, ...fields } });
  });

  it('regression: validate every comparison arm and binary before forwarding a result', async () => {
    for (const arm of ['baseline', 'retrieval', 'candidate']) {
      for (const invalid of [
        null, [], { ...measured, rougeL: -1 }, { ...measured, rougeL: 1.01 },
        { ...measured, peakBytes: -1 }, { ...measured, loadMs: NaN }, { ...measured, latencyMs: 0 },
        { ...measured, tokensPerSec: -1 }, { ...measured, tokensPerSec: '4' },
      ]) await rejectsResult({ ...result, report: { ...result.report, [arm]: invalid } });
    }
    for (const key of ['base', 'model', 'adapter']) {
      await rejectsResult({ ...result, [key]: new ArrayBuffer(0) });
      await rejectsResult({ ...result, [key]: new Uint8Array(1) });
    }
  });

  it('regression: reject invalid splits and pre-cancelled runs before creating any worker', async () => {
    const { workers, controller } = setup();
    await expect(runContainerTraining({ ...request, eval: request.train }, undefined, controller.signal)).rejects.toThrow();
    controller.abort();
    await expect(runContainerTraining(request, undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers).toHaveLength(0);
  });

  it.each(['abort', 'timeout', 'error', 'unreadable', 'missing', 'failed'])('regression: terminate on %s without forwarding raw diagnostics', async fault => {
    vi.useFakeTimers();
    const { workers, controller } = setup();
    const pending = runContainerTraining(request, undefined, controller.signal);
    const worker = workers[0];
    if (fault === 'abort') controller.abort();
    if (fault === 'timeout') vi.advanceTimersByTime(15 * 60_000);
    if (fault === 'error') worker.onerror?.({ preventDefault: vi.fn() });
    if (fault === 'unreadable') worker.onmessageerror?.();
    if (fault === 'missing') worker.onmessage?.({ data: { type: 'result', result: { report: {} } } });
    if (fault === 'failed') worker.onmessage?.({ data: { type: 'error', detail: 'private' } });
    const expected = fault === 'abort' ? 'AbortError' : fault === 'timeout' ? 'TimeoutError' : 'containerTrainingFailed';
    await expect(pending).rejects.toMatchObject({ message: expected });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
