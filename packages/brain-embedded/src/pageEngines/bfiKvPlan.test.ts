import { describe, expect, it } from 'vitest';
import type { LocalCatalogModel, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { BFI_PREFIX_BUDGET_OPTION, BFI_PREFIX_CACHE_TOKENS, kvCompatibilityOf, planBfiLoad } from './bfiKvPlan';

const row = {
  ref: 'local/bfi/m',
  model: 'm',
  family: 'qwen3',
  bytes: 1000,
  contextTokens: 8192,
  kv: { layers: 28, kvHeads: 8, headDim: 128 },
  requires: { minBufferBytes: 1 },
} as unknown as LocalCatalogModel;
const device = (f16: boolean): LocalDeviceSupport => ({ supported: true, f16, maxBufferBytes: 2 ** 28 });

describe('kvCompatibilityOf', () => {
  it('is stable for the same row, backend and device', () => {
    expect(kvCompatibilityOf(row, 'webgpu', device(true)).key).toBe(kvCompatibilityOf(row, 'webgpu', device(true)).key);
  });
  it('differs when the weights, the backend or the KV dtype differ', () => {
    const base = kvCompatibilityOf(row, 'webgpu', device(true)).key;
    expect(kvCompatibilityOf({ ...row, bytes: 2000 }, 'webgpu', device(true)).key).not.toBe(base);
    expect(kvCompatibilityOf(row, 'cpu', device(true)).key).not.toBe(base);
    expect(kvCompatibilityOf(row, 'webgpu', device(false)).key).not.toBe(base);
  });
});

describe('planBfiLoad', () => {
  it('sizes the prefix cache as KV for a bounded token count at the stored dtype (f16 on WebGPU, f32 on the CPU)', () => {
    const perToken = 28 * 8 * 128 * 2;
    expect(planBfiLoad(row, 'webgpu', device(true))[BFI_PREFIX_BUDGET_OPTION]).toBe(perToken * 2 * 8192);
    expect(planBfiLoad(row, 'cpu', device(true))[BFI_PREFIX_BUDGET_OPTION]).toBe(perToken * 4 * 8192);
  });
  it('returns kvDtype f16 when the adapter has f16 and f32 when it does not (or on the CPU)', () => {
    expect(planBfiLoad(row, 'webgpu', device(true)).kvDtype).toBe('f16');
    expect(planBfiLoad(row, 'webgpu', device(false)).kvDtype).toBe('f32');
    expect(planBfiLoad(row, 'cpu', device(true)).kvDtype).toBe('f32');
  });
  it('is bounded by BFI_PREFIX_CACHE_TOKENS', () => {
    const big = { ...row, contextTokens: 1_000_000 } as LocalCatalogModel;
    expect(planBfiLoad(big, 'webgpu', device(true))[BFI_PREFIX_BUDGET_OPTION]).toBe(28 * 8 * 128 * 2 * 2 * BFI_PREFIX_CACHE_TOKENS);
  });
  it('plans nothing for a row with no KV shape', () => {
    expect(planBfiLoad({ ...row, kv: undefined } as LocalCatalogModel, 'webgpu', device(true))).toEqual({});
  });
});
