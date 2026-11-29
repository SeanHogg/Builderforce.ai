import { afterEach, describe, expect, it, vi } from 'vitest';
import { MambaEngine } from './mamba-engine';

describe('MambaEngine lifecycle', () => {
  it('releases every owned WebGPU resource exactly once', () => {
    const engine = new MambaEngine('agent-1', 'project-1');
    const destroyers = Array.from({ length: 7 }, () => vi.fn());
    const [params, state, input, stateOut, output, readback, device] = destroyers;

    const internals = engine as unknown as {
      gpuBackend: unknown;
      gpuReady: boolean;
    };
    internals.gpuBackend = {
      paramsBuffer: { destroy: params },
      stateBuffer: { destroy: state },
      inputBuffer: { destroy: input },
      stateOutBuffer: { destroy: stateOut },
      outputBuffer: { destroy: output },
      readbackBuffer: { destroy: readback },
      device: { destroy: device },
    };
    internals.gpuReady = true;

    engine.dispose();
    engine.dispose();

    expect(destroyers.every((destroy) => destroy.mock.calls.length === 1)).toBe(true);
    expect(internals.gpuBackend).toBeNull();
    expect(internals.gpuReady).toBe(false);
  });
});

describe('MambaEngine WebGPU boot', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubGpu(lost: Promise<{ reason?: string }>) {
    const buffer = () => ({ destroy: vi.fn() });
    const device = {
      lost,
      destroy: vi.fn(),
      createShaderModule: () => ({}),
      createComputePipelineAsync: async () => ({}),
      createBuffer: buffer,
      queue: { writeBuffer: vi.fn() },
    };
    const adapter = { limits: {}, features: new Set<string>(), requestDevice: vi.fn(async () => device) };
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => adapter } });
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, STORAGE: 4, COPY_SRC: 8, MAP_READ: 16 });
    return { adapter };
  }

  it('regression: boots through the memory-engine adapter probe with no extra limits', async () => {
    const { adapter } = stubGpu(new Promise(() => undefined));
    const engine = new MambaEngine('agent-1', 'project-1');
    await engine.init();
    expect(adapter.requestDevice).toHaveBeenCalledWith({ requiredLimits: {} });
    expect((engine as unknown as { gpuBackend: unknown }).gpuBackend).not.toBeNull();
  });

  it('regression: a lost device drops the GPU backend so steps fall back to the JS scan', async () => {
    stubGpu(Promise.resolve({ reason: 'unknown' }));
    const engine = new MambaEngine('agent-1', 'project-1');
    await engine.init();
    await Promise.resolve();
    await Promise.resolve();
    expect((engine as unknown as { gpuBackend: unknown }).gpuBackend).toBeNull();
  });
});
