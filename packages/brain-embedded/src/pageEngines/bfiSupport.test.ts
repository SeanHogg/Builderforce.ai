import { afterEach, describe, expect, it, vi } from 'vitest';
import { gpu } from '../test/fakeBfi';
import { bfiSupportWithoutWasm, withGpuRefused, withPeerBackends } from './bfiSupport';

afterEach(() => {
  vi.unstubAllGlobals();
});

const GIB = 1024 ** 3;

describe('withGpuRefused', () => {
  it('regression: a merged record names the models either side\'s GPU refused, each once', () => {
    const own = withGpuRefused(gpu, ['a', 'b']);
    const peer = withGpuRefused(gpu, ['b', 'c']);
    expect([...(withPeerBackends(own, ['webgpu'], peer).gpuRefused ?? [])].sort()).toEqual(['a', 'b', 'c']);
    expect(withPeerBackends(own, ['webgpu'], undefined).gpuRefused).toEqual(['a', 'b']);
  });

  it('leaves a record whose GPU refused nothing as it is', () => {
    expect(withGpuRefused(gpu, [])).toBe(gpu);
  });
});

describe('bfiSupportWithoutWasm — device probes come from memory-engine/device', () => {
  it('regression: reads SIMD through the shared detector — no SIMD means no CPU backend and no WebGPU either', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => false });
    const support = await bfiSupportWithoutWasm(8 * GIB);
    expect(support.backends?.cpu?.supported).toBe(false);
    expect(support.backends?.webgpu).toMatchObject({ supported: false, reason: 'wasm_simd_unavailable' });
  });

  it('regression: reads the reported device memory through the shared probe', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', { deviceMemory: 8 });
    const support = await bfiSupportWithoutWasm();
    expect(support.backends?.cpu?.supported).toBe(true);
    expect(support.backends?.cpu?.deviceMemoryBytes).toBe(8 * GIB);
  });

  it('an unreported device memory leaves the CPU record without one', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', {});
    const support = await bfiSupportWithoutWasm();
    expect(support.backends?.cpu?.deviceMemoryBytes).toBeUndefined();
  });
});
