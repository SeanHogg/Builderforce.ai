import { describe, expect, it } from 'vitest';
import { deviceArchitectures, localArchitectureRefusal, localModelFit, type LocalDeviceSupport } from './fit.js';
import { tenantCatalogRows } from './tenantCatalog.js';

const GIB = 1024 ** 3;

type Families = readonly string[] | undefined;
const listed = (architectures: Families) => (architectures ? { architectures } : {});

/** A device whose backends are described by what they load; `false` = that backend is not supported. */
function device(webgpu: Families | false, cpu: Families | false): LocalDeviceSupport {
  const limits = { maxBufferBytes: 4 * GIB, f16: true };
  return {
    supported: webgpu !== false,
    ...limits,
    backends: {
      webgpu: { supported: webgpu !== false, ...limits, ...listed(webgpu === false ? [] : webgpu) },
      cpu: { supported: cpu !== false, simd: true, threads: 4, deviceMemoryBytes: 16 * GIB, maxMemoryBytes: 4 * GIB, ...listed(cpu === false ? [] : cpu) },
    },
  };
}

/** The tenant row of a gguf of `architecture` (none recorded when undefined). */
function ggufRow(architecture?: string) {
  const [row] = tenantCatalogRows([{ id: 'a1', format: 'gguf', ...(architecture ? { architecture } : {}), files: [{ path: 'model.gguf', bytes: 1024 }] }]);
  return row!;
}

const REFUSED = (detail: string) => ({ fits: false, reason: 'architecture_unsupported', detail });

describe('deviceArchitectures', () => {
  it('is the union over the supported backends, once each', () => {
    expect(deviceArchitectures(device(['qwen3', 'llama'], ['qwen3', 'gemma']))).toEqual(['qwen3', 'llama', 'gemma']);
  });

  it('regression: an unsupported backend adds nothing, even when its record still lists families', () => {
    const support = device(false, ['qwen3']);
    support.backends!.webgpu!.architectures = ['llama'];
    expect(deviceArchitectures(support)).toEqual(['qwen3']);
    expect(deviceArchitectures(device(false, false))).toEqual([]);
  });

  it('regression: a supported backend without the field loads only qwen3, as does a record without backends', () => {
    expect(deviceArchitectures(device(undefined, undefined))).toEqual(['qwen3']);
    expect(deviceArchitectures({ supported: true, f16: true, maxBufferBytes: GIB })).toEqual(['qwen3']);
  });
});

describe('localModelFit: the GGUF family', () => {
  it.each(['gemma2', 'qwen2'])('regression: a tenant %s gguf is listed, and never fits, with the typed reason', (family) => {
    const row = ggufRow(family);
    expect(row.model).toBe('tenant-a1');
    expect(localArchitectureRefusal(row)).toBe('architecture_unsupported');
    expect(localModelFit(row, device(['qwen3'], ['qwen3']))).toEqual(REFUSED(family));
    expect(localModelFit(row, device(undefined, undefined))).toEqual(REFUSED(family));
  });

  it.each(['llama', 'qwen35', 'gemma3', 'phi3'])('regression: %s fits only on a backend that lists it', (family) => {
    const row = ggufRow(family);
    expect(localArchitectureRefusal(row)).toBeUndefined();
    expect(localModelFit(row, device(undefined, ['qwen3', family]))).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit(row, device(['qwen3'], ['qwen3']))).toEqual(REFUSED(family));
    expect(localModelFit(row, device(false, undefined))).toEqual(REFUSED(family));
    expect(localModelFit(row, device(undefined, false))).toEqual(REFUSED(family));
  });

  it('regression: a qwen3 row and a row that records no family still run', () => {
    for (const row of [ggufRow('qwen3'), ggufRow()]) {
      expect(localArchitectureRefusal(row)).toBeUndefined();
      expect(localModelFit(row, device(['qwen3'], ['qwen3']))).toEqual({ fits: true, backend: 'webgpu' });
    }
  });

  it('regression: without a GPU the empty webgpu list refuses nothing: qwen3 runs on the CPU', () => {
    expect(localModelFit(ggufRow('qwen3'), device(false, ['qwen3']))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: an engine that sends no list still loads qwen3', () => {
    expect(localModelFit(ggufRow('qwen3'), device(undefined, undefined))).toEqual({ fits: true, backend: 'webgpu' });
    expect(localModelFit(ggufRow('qwen3'), device(false, undefined))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: explicitly empty backend lists do not fall back to qwen3', () => {
    expect(localModelFit(ggufRow('qwen3'), device([], []))).toEqual(REFUSED('qwen3'));
  });

  it('regression: with no backend at all the reason is the device, never the family', () => {
    for (const family of ['qwen3', 'llama']) {
      expect(localModelFit(ggufRow(family), device(false, false))).toEqual({ fits: false, reason: 'webgpu_unavailable' });
    }
  });

  it('regression: the family is compared exactly: Qwen3 is refused up front', () => {
    expect(localModelFit(ggufRow('Qwen3'), device(['qwen3'], ['qwen3']))).toEqual(REFUSED('Qwen3'));
  });

  it('regression: a family only one backend loads is placed on that backend, not refused', () => {
    expect(localModelFit(ggufRow('llama'), device(['qwen3'], ['qwen3', 'llama']))).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit(ggufRow('llama'), device(['qwen3', 'llama'], ['qwen3']))).toEqual({ fits: true, backend: 'webgpu' });
  });

  it('a family only the GPU loads is not sent to the CPU when the GPU cannot hold it', () => {
    const small = { ...device(['llama'], ['qwen3']), maxBufferBytes: 1 };
    expect(localModelFit(ggufRow('llama'), small)).toEqual({ fits: false, reason: 'buffer_too_small' });
  });
});

describe('tenant rows: a LoRA adapter is judged by its base', () => {
  const adapterOver = (architecture?: string) =>
    tenantCatalogRows([
      { id: 'b1', format: 'gguf', ...(architecture ? { architecture } : {}), files: [{ path: 'model.gguf', bytes: 1024 }] },
      { id: 'l1', format: 'lora-adapter', baseArtifactId: 'b1', files: [{ path: 'adapter_model.safetensors', bytes: 8 }] },
    ]).find((row) => row.model === 'tenant-l1')!;

  it('regression: an adapter over an unsupported base is refused; over qwen3 or an unknown base it runs', () => {
    expect(localModelFit(adapterOver('llama'), device(['qwen3'], ['qwen3', 'llama']))).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit(adapterOver('llama'), device(['qwen3'], ['qwen3']))).toEqual(REFUSED('llama'));
    expect(localModelFit(adapterOver('qwen3'), device(['qwen3'], ['qwen3'])).fits).toBe(true);
    expect(localModelFit(adapterOver(), device(['qwen3'], ['qwen3'])).fits).toBe(true);
  });

  it('regression: a format bfi does not run carries no family to refuse', () => {
    const [onnx] = tenantCatalogRows([{ id: 'o1', format: 'onnx', architecture: 'llama', files: [{ path: 'model.onnx', bytes: 8 }] }]);
    expect(onnx!.requires.architecture).toBeUndefined();
  });
});
