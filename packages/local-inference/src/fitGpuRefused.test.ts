import { describe, expect, it } from 'vitest';
import { localCatalogModel } from './catalog.js';
import { localModelFit, type LocalDeviceSupport } from './fit.js';

/** A model the engine's GPU refused is placed on the CPU, or refused; every other model keeps the GPU. */
const row = localCatalogModel('local/bfi/bonsai-1.7b-q1_0')!;
const cpu = { supported: true, simd: true, threads: 1, kvBudgetBytes: 2 ** 29, maxMemoryBytes: 2 ** 32, deviceMemoryBytes: 2 ** 34 };
const device: LocalDeviceSupport = { supported: true, f16: true, maxBufferBytes: 2 ** 31, backends: { cpu }, gpuRefused: [row.ref] };

describe('localModelFit — a model the GPU refused', () => {
  it('regression: runs on the CPU when it fits there, and leaves the other models on the GPU', () => {
    expect(localModelFit(row, device)).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit({ ...row, ref: 'local/bfi/another' }, device)).toEqual({ fits: true, backend: 'webgpu' });
  });

  it('regression: does not fit when the CPU cannot hold it', () => {
    expect(localModelFit(row, { ...device, backends: {} })).toMatchObject({ fits: false, reason: 'webgpu_unavailable' });
    expect(localModelFit(row, { ...device, backends: { cpu: { ...cpu, maxMemoryBytes: 1 } } })).toEqual({ fits: false, reason: 'memory_insufficient' });
  });
});
