import { describe, expect, it, vi } from 'vitest';
import { localCatalogModel, type LocalCatalogModel, type LocalCpuSupport, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { BONSAI, fakeBfi, gpu, roomyCpu, streaming } from '../test/fakeBfi';
import { predictedContext } from './bfiContext';
import { BFI_PREFIX_CACHE_TOKENS, kvCompatibilityOf, planBfiLoad } from './bfiKvPlan';

/** The conversation of a model with experts is kept in q8_0 on the CPU; every other model's as before. */
const base = localCatalogModel(`local/bfi/${BONSAI}`)!;
/** GLM 4.5 Air's attention shape: 47 blocks, of which the engine leaves out the MTP one. */
const GLM_KV = { layers: 46, kvHeads: 8, headDim: 128 };
const rowOf = (architecture?: string): LocalCatalogModel =>
  ({ ...base, contextTokens: 131_072, kv: GLM_KV, requires: { ...base.requires, ...(architecture ? { architecture } : {}) } });
/** The same as a tenant's row, which has no attention shape. */
const unshaped = (architecture?: string): LocalCatalogModel => {
  const { kv: _kv, ...row } = rowOf(architecture);
  return row;
};
const device = (cpu: Partial<LocalCpuSupport> = {}): LocalDeviceSupport => ({ ...gpu, f16: true, backends: { cpu: { ...roomyCpu, ...cpu } } });
const found = { architecture: 'glm4moe', totalBytes: 40, memoryBytes: 50, tokenBytes: 4, minBudgetBytes: 8, stepBytes: 2, contextTokens: 21_248 };

describe('planBfiLoad — a model with experts on the CPU', () => {
  it.each(['qwen3moe', 'glm4moe'])('regression: %s keeps its conversation in q8_0, and the prefix cache is sized at that width', (family) => {
    // 34 bytes per 32 values, keys and values.
    const perToken = (46 * 8 * 128 * 2 * 34) / 32;
    expect(planBfiLoad(rowOf(family), 'cpu', device())).toEqual({ kvDtype: 'q8_0', prefixCacheBudgetBytes: perToken * BFI_PREFIX_CACHE_TOKENS });
  });

  it('regression: a row without an attention shape still says q8_0, or the engine would take f32', () => {
    expect(planBfiLoad(unshaped('glm4moe'), 'cpu', device())).toEqual({ kvDtype: 'q8_0' });
    expect(planBfiLoad(unshaped('qwen3'), 'cpu', device())).toEqual({});
    expect(planBfiLoad(unshaped('glm4moe'), 'webgpu', device())).toEqual({});
  });

  it('regression: a row that names no family goes by the experts the engine found in its file', () => {
    expect(planBfiLoad(unshaped(), 'cpu', device({ expertSizes: { [base.ref]: found } }))).toEqual({ kvDtype: 'q8_0' });
    expect(planBfiLoad(unshaped(), 'cpu', device({ expertSizes: { 'local/bfi/other': found } }))).toEqual({});
  });

  it('regression: other models, and every model on the GPU, keep their type', () => {
    for (const family of ['qwen3', 'llama', undefined]) expect(planBfiLoad(rowOf(family), 'cpu', device()).kvDtype).toBe('f32');
    expect(planBfiLoad(rowOf('glm4moe'), 'webgpu', device()).kvDtype).toBe('f16');
  });

  it('regression: the compatibility key carries the type', () => {
    // The two rows differ in their family alone, which the key does not name.
    expect(kvCompatibilityOf(unshaped('glm4moe'), 'cpu', device()).attentionConfig).toBe('shape=unknown:cpu:kv=q8_0');
    expect(kvCompatibilityOf(unshaped('qwen3'), 'cpu', device()).attentionConfig).toBe('shape=unknown:cpu:kv=f32');
  });
});

describe('predictedContext — a model with experts on the CPU', () => {
  const asked = (row: LocalCatalogModel) => {
    const { module } = fakeBfi(streaming);
    const contextFor = vi.fn((_shape: object) => 21_000);
    module.BfiEngine.contextFor = contextFor;
    expect(predictedContext(module.BfiEngine, row, device(), 'cpu')).toBe(21_000);
    return contextFor.mock.calls[0]![0];
  };

  it('regression: the window is predicted for the type the load asks for', () => {
    expect(asked(rowOf('glm4moe'))).toMatchObject({ ...GLM_KV, backend: 'cpu', kvDtype: 'q8_0' });
    expect(asked(rowOf('qwen3'))).not.toHaveProperty('kvDtype');
  });

  it('regression: a row without an attention shape has the window the engine read from its file, on the CPU alone', () => {
    const { BfiEngine } = fakeBfi(streaming).module;
    const read = device({ expertSizes: { [base.ref]: found } });
    expect(predictedContext(BfiEngine, unshaped('glm4moe'), read, 'cpu')).toBe(21_248);
    expect(predictedContext(BfiEngine, unshaped('glm4moe'), read, 'webgpu')).toBe(2_048);
    // Not read: not downloaded, a model without experts, or an addon from before that figure.
    expect(predictedContext(BfiEngine, unshaped('glm4moe'), device(), 'cpu')).toBe(2_048);
    expect(predictedContext(BfiEngine, unshaped('qwen3'), device({ expertSizes: {} }), 'cpu')).toBe(2_048);
    const { contextTokens: _none, ...older } = found;
    expect(predictedContext(BfiEngine, unshaped('glm4moe'), device({ expertSizes: { [base.ref]: older as typeof found } }), 'cpu')).toBe(2_048);
  });
});
