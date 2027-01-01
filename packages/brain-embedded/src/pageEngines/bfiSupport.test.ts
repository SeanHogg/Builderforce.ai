import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOADABLE_GGUF_ARCHITECTURES } from '@builderforce/model-artifact';
import { BFI_CPU_LIMITS, deviceArchitectures, localModelFit } from '@seanhogg/builderforce-local-inference';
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
    expect(support.backends?.cpu?.architectures).toEqual([]);
    expect(deviceArchitectures(support)).toEqual([]);
    expect(support.backends?.webgpu).toMatchObject({ supported: false, reason: 'wasm_simd_unavailable' });
  });

  it('regression: bundled WASM advertises the released CPU families before loading, without expanding WebGPU', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', {
      gpu: { requestAdapter: async () => ({ features: new Set(), limits: { maxBufferSize: GIB, maxStorageBufferBindingSize: GIB } }) },
    });
    const support = await bfiSupportWithoutWasm(8 * GIB);
    expect(support.backends?.cpu?.architectures).toEqual(LOADABLE_GGUF_ARCHITECTURES);
    expect(deviceArchitectures(withPeerBackends(support, ['webgpu'], undefined))).toEqual(['qwen3']);
    for (const architecture of ['qwen35', 'llama', 'phi3', 'gemma3', 'mamba']) {
      const requires = { architecture, minBufferBytes: 1, cpu: { minDeviceMemoryBytes: GIB } };
      expect(localModelFit({ requires, bytes: 2048 }, support)).toEqual({ fits: true, backend: 'cpu' });
    }
  });

  it('regression: before a Mamba header is read, reserve the full CPU state budget', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', {});
    const support = await bfiSupportWithoutWasm(8 * GIB);
    const cpu = support.backends!.cpu!;
    const requires = { architecture: 'mamba', minBufferBytes: 1, cpu: { minDeviceMemoryBytes: GIB } };
    const bytes = cpu.maxMemoryBytes! - cpu.kvBudgetBytes! - BFI_CPU_LIMITS.cpuWorkingSetBytes;
    expect(localModelFit({ requires, bytes }, support)).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit({ requires, bytes: bytes + 1 }, support)).toEqual({ fits: false, reason: 'memory_insufficient' });
  });

  it('regression: reads the reported device memory through the shared probe', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', { deviceMemory: 8 });
    const support = await bfiSupportWithoutWasm();
    expect(support.backends?.cpu?.supported).toBe(true);
    expect(deviceArchitectures(support)).toEqual(LOADABLE_GGUF_ARCHITECTURES);
    expect(support.backends?.cpu?.deviceMemoryBytes).toBe(8 * GIB);
  });

  it('an unreported device memory leaves the CPU record without one', async () => {
    vi.stubGlobal('WebAssembly', { validate: () => true });
    vi.stubGlobal('navigator', {});
    const support = await bfiSupportWithoutWasm();
    expect(support.backends?.cpu?.deviceMemoryBytes).toBeUndefined();
  });
});
