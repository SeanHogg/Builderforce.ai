import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatLocalModelRef, localCatalogModel, localModelFit, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { restrictBackends } from './bfiSupport';
import { createBfiBackendAdvisor } from './bfiBackendAdvisor';
import type { ChatCompletionChunk, ChatCompletionsRequest } from './types';

afterEach(() => {
  vi.restoreAllMocks();
});

const GIB = 1024 ** 3;
const row = localCatalogModel(formatLocalModelRef('bfi', 'bonsai-1.7b-q1_0'))!;

const cpu = { supported: true, simd: true, threads: 1, kvBudgetBytes: 512 * 1024 ** 2, maxMemoryBytes: 4 * GIB, deviceMemoryBytes: 16 * GIB };
const gpuOnly: LocalDeviceSupport = { supported: true, f16: false, maxBufferBytes: 2 ** 28 };
const both: LocalDeviceSupport = { ...gpuOnly, backends: { cpu } };

const body = (content = 'hello there'): ChatCompletionsRequest => ({ model: 'bonsai-1.7b-q1_0', messages: [{ role: 'user', content }], stream: true });
const roomy = async (): Promise<number> => 100_000;

const text = (content: string): ChatCompletionChunk => ({ choices: [{ index: 0, delta: { content }, finish_reason: null }] });
async function* stream(...parts: string[]): AsyncGenerator<ChatCompletionChunk> {
  for (const part of parts) yield text(part);
}
const drain = async (chunks: AsyncIterable<ChatCompletionChunk>): Promise<string[]> => {
  const out: string[] = [];
  for await (const chunk of chunks) out.push(chunk.choices[0]?.delta.content ?? '');
  return out;
};

describe('bfi backend advisor', () => {
  it('precondition: the fixture really fits on both backends, and on one only without a CPU record', () => {
    expect(localModelFit(row, restrictBackends(both, ['webgpu'])).fits).toBe(true);
    expect(localModelFit(row, restrictBackends(both, ['cpu'])).fits).toBe(true);
    expect(localModelFit(row, restrictBackends(gpuOnly, ['cpu'])).fits).toBe(false);
  });

  it('leaves the fit alone, unobserved and unlogged, when the model fits only one backend', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const placement = await createBfiBackendAdvisor().place(row, gpuOnly, body(), roomy);
    expect(placement.fit).toEqual({ fits: true, backend: 'webgpu' });
    const chunks = stream('a');
    expect(placement.observe(chunks)).toBe(chunks);
    expect(info).not.toHaveBeenCalled();
  });

  it('passes an unfit model through as the fit says', async () => {
    const placement = await createBfiBackendAdvisor().place(row, { supported: false, f16: false, maxBufferBytes: 0 }, body(), roomy);
    expect(placement.fit.fits).toBe(false);
  });

  it('where it fits on both, the controller plans the backend and its reasoning trail is logged', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const placement = await createBfiBackendAdvisor().place(row, both, body(), roomy);
    expect(placement.fit.fits).toBe(true);
    expect(['webgpu', 'cpu']).toContain((placement.fit as { backend: string }).backend);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/BuilderForce page engine: bfi backend: bonsai-1\.7b-q1_0 on (webgpu|cpu); /));
    expect(info.mock.calls[0]![0]).toContain('cpu estimate');
  });

  it('regression: a learned CPU plan is honoured when the CPU window holds the turn', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const advisor = createBfiBackendAdvisor({ controller: { cpuOnly: true } });
    const placement = await advisor.place(row, both, body(), roomy);
    expect(placement.fit).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: native short turns prefer CPU only with enough context and no resident GPU', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let cold = true;
    const advisor = createBfiBackendAdvisor({ preferCpuStartup: () => cold });
    const short = { ...body(), max_tokens: 24 };
    expect((await advisor.place(row, both, short, roomy)).fit).toEqual({ fits: true, backend: 'cpu' });
    expect((await advisor.place(row, both, short, async () => 1)).fit).toEqual({ fits: true, backend: 'webgpu' });
    for (const request of [body('x'.repeat(513)), { ...short, tools: [{}] }, { ...body(), max_completion_tokens: 256 }]) {
      const normal = await createBfiBackendAdvisor().place(row, both, request, roomy);
      expect((await advisor.place(row, both, request, roomy)).fit).toEqual(normal.fit);
    }
    cold = false;
    expect((await advisor.place(row, both, short, roomy)).fit).toEqual({ fits: true, backend: 'webgpu' });
  });

  it('regression: a turn is never moved to a backend whose window cannot hold it', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const advisor = createBfiBackendAdvisor({ controller: { cpuOnly: true } });
    const placement = await advisor.place(row, both, body('x'.repeat(4_000)), async (backend) => (backend === 'cpu' ? 64 : 100_000));
    expect(placement.fit).toEqual({ fits: true, backend: 'webgpu' });
    expect(info.mock.calls[0]![0]).toContain('kept webgpu');
  });

  it('observe hands every chunk through unchanged and in order', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const placement = await createBfiBackendAdvisor().place(row, both, body(), roomy);
    expect(await drain(placement.observe(stream('He', 'llo', '!')))).toEqual(['He', 'llo', '!']);
  });

  it('regression: what the controller learns is the backend that RAN, even when the plan was overridden', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const advisor = createBfiBackendAdvisor({ controller: { cpuOnly: true }, learner: { epsilon: 0, minSamples: 1 } });
    // The CPU plan is overridden to webgpu (window too small); the turn then runs on webgpu.
    const placement = await advisor.place(row, both, body('x'.repeat(4_000)), async (backend) => (backend === 'cpu' ? 64 : 100_000));
    await drain(placement.observe(stream('a', 'b')));
    // Only one strategy (gpu-only) has a sample: nothing to recommend, and no tuning line.
    expect(info.mock.calls.some((call) => String(call[0]).includes(' tuning: '))).toBe(false);
  });
});
