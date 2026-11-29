import { afterEach, describe, expect, it, vi } from 'vitest';
import { bfiSupportWithoutWasm } from './bfiSupport';

afterEach(() => {
  vi.unstubAllGlobals();
});

const GIB = 1024 ** 3;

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
