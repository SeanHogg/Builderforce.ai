import { describe, expect, it } from 'vitest';
import { LOADABLE_GGUF_ARCHITECTURES } from '@builderforce/model-artifact';
import { BFI_CPU_LIMITS } from './bfiLimits.generated.js';
import { localArchitectureRefusal, localModelFit, type LocalCpuSupport, type LocalDeviceSupport } from './fit.js';

/** A mixture-of-experts model on the CPU: held whole, read from disk in part, or refused. */
const GIB = 1024 ** 3;
const REF = 'local/bfi/mixture';
const experts = { architecture: 'qwen3moe', totalBytes: 40 * GIB, memoryBytes: 40 * GIB, tokenBytes: GIB, minBudgetBytes: 2 * GIB, stepBytes: 0, contextTokens: 8_192 };
const model = {
  ref: REF,
  bytes: 44 * GIB,
  requires: { architecture: 'qwen3moe', minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 64 * GIB } },
};

/** A machine that grants the engine `grantGib` beside its KV cache and working set, and knows the model's file. */
function device(grantGib: number, extra: Partial<LocalCpuSupport> = {}): LocalDeviceSupport {
  const cpu: LocalCpuSupport = {
    supported: true,
    simd: true,
    threads: 8,
    kvBudgetBytes: GIB,
    maxMemoryBytes: grantGib * GIB + GIB + BFI_CPU_LIMITS.cpuWorkingSetBytes,
    deviceMemoryBytes: 128 * GIB,
    architectures: ['qwen3', 'qwen3moe'],
    pagesExperts: true,
    expertSizes: { [REF]: experts },
    ...extra,
  };
  return { supported: false, f16: false, maxBufferBytes: 0, backends: { cpu } };
}
const refused = { fits: false, reason: 'memory_insufficient' };

describe('localModelFit — a model whose experts can be read from disk', () => {
  it('says nothing of the disk when all of it fits', () => {
    expect(localModelFit(model, device(44))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: a model larger than the memory fits when the rest of it and the least for its experts do, and says it reads from disk', () => {
    expect(localModelFit(model, device(43))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
    // 4 GiB are not experts, and 2 GiB is the least for those that are.
    expect(localModelFit(model, device(6))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
  });

  it('regression: below that least it is refused', () => {
    expect(localModelFit(model, device(5.9))).toEqual(refused);
  });

  it('regression: the memory of a step counts, held whole and read from disk', () => {
    const stepping = { expertSizes: { [REF]: { ...experts, stepBytes: GIB } } };
    expect(localModelFit(model, device(44, stepping))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
    expect(localModelFit(model, device(45, stepping))).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit(model, device(6, stepping))).toEqual(refused);
    expect(localModelFit(model, device(7, stepping))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
  });

  it('regression: is refused on a host that gives the engine no file (the browser)', () => {
    expect(localModelFit(model, device(43, { pagesExperts: false }))).toEqual(refused);
    expect(localModelFit(model, device(44, { pagesExperts: false }))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: a model whose file nobody has read yet is offered as one that may not run', () => {
    const unread = { expertSizes: {} };
    expect(localModelFit(model, device(44, unread))).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit(model, device(43, unread))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: 'unknown' });
    expect(localModelFit(model, device(43, { ...unread, pagesExperts: false }))).toEqual(refused);
  });

  it('a model without experts, or of a family nobody named, is held whole or refused', () => {
    for (const architecture of ['qwen3', undefined]) {
      const dense = { ...model, ref: 'local/bfi/dense', requires: { ...model.requires, architecture } };
      expect(localModelFit(dense, device(44))).toEqual({ fits: true, backend: 'cpu' });
      expect(localModelFit(dense, device(43))).toEqual(refused);
    }
  });

  it('the RAM floor of the row is for all of its weights: below it the model is read from disk', () => {
    expect(localModelFit(model, device(44, { deviceMemoryBytes: 32 * GIB }))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
  });

  it('counts the experts at their size in memory, where that is more than in the file', () => {
    const grown = { expertSizes: { [REF]: { ...experts, memoryBytes: 60 * GIB } } };
    expect(localModelFit(model, device(44, grown))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
    expect(localModelFit(model, device(64, grown))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('a family the engine does not list stays refused by family', () => {
    expect(localModelFit(model, device(44, { architectures: ['qwen3'] }))).toMatchObject({ fits: false, detail: 'qwen3moe' });
  });

  it('regression: an adapter over a model with experts is refused, as the engine refuses it, by the family and by the file', () => {
    const over = (adapterOf: string | undefined) => ({ kind: 'tenant' as const, artifactId: 'a1', files: ['adapter.safetensors'], baseRef: REF, ...(adapterOf ? { adapterOf } : {}) });
    const adapter = { ...model, ref: 'local/bfi/adapter', source: over('base') };
    const byFamily = { fits: false, reason: 'architecture_unsupported', detail: 'qwen3moe' };
    expect(localModelFit(adapter, device(44, { expertSizes: {} }))).toEqual(byFamily);
    // Its base names no family, but the engine found experts in the base's file.
    const { architecture: _unnamed, ...requires } = model.requires;
    expect(localModelFit({ ...adapter, requires }, device(44))).toMatchObject({ fits: false, reason: 'architecture_unsupported' });
    // The model itself, and an adapter over a dense one, are not concerned.
    expect(localModelFit({ ...adapter, source: over(undefined) }, device(44))).toEqual({ fits: true, backend: 'cpu' });
    const dense = { ...adapter, source: { ...over('base'), baseRef: 'local/bfi/dense' }, requires: { ...model.requires, architecture: 'qwen3' } };
    expect(localModelFit(dense, device(44))).toEqual({ fits: true, backend: 'cpu' });
  });

  it('regression: before any engine answers, an adapter over a family with experts is refused and the family itself is not', () => {
    for (const architecture of ['qwen3moe', 'glm4moe']) {
      const row = { requires: { minBufferBytes: 1, architecture }, source: { kind: 'tenant' as const, artifactId: 'a1', files: ['model'], baseRef: REF } };
      expect(localArchitectureRefusal(row)).toBeUndefined();
      expect(localArchitectureRefusal({ ...row, source: { ...row.source, adapterOf: 'base' } })).toBe('architecture_unsupported');
    }
  });

  it('regression: a real GLM 4.5 Air file runs from disk on a PC with 64 GiB, and is too large for the browser', () => {
    const file = 73e9;
    const glm = { ref: REF, bytes: file, requires: { architecture: 'glm4moe', minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 2 * file } } };
    const cpu = { deviceMemoryBytes: 64 * GIB, architectures: LOADABLE_GGUF_ARCHITECTURES };
    const pc = { ...cpu, maxMemoryBytes: 32 * GIB, kvBudgetBytes: 2 * GIB };
    const sizes = { ...experts, architecture: 'glm4moe', totalBytes: 68e9, memoryBytes: 75e9 };
    expect(localModelFit(glm, device(0, { ...pc, expertSizes: {} }))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: 'unknown' });
    expect(localModelFit(glm, device(0, { ...pc, expertSizes: { [REF]: sizes } }))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
    // The wasm reads no files, and its memory ends at 4 GiB; its GPU loads only qwen3.
    const browser = device(0, { ...cpu, maxMemoryBytes: BFI_CPU_LIMITS.wasm32MemoryBytes, pagesExperts: false, expertSizes: {} });
    expect(localModelFit(glm, browser)).toEqual(refused);
    expect(localModelFit(glm, { ...browser, supported: true, maxBufferBytes: 4 * GIB })).toEqual(refused);
  });

  it('regression: a row that names no family is judged by the one its file names', () => {
    const { architecture: _unnamed, ...requires } = model.requires;
    const unnamed = { ...model, requires };
    const other = { expertSizes: { [REF]: { ...experts, architecture: 'mixtral' } } };
    expect(localModelFit(unnamed, device(44, other))).toEqual({ fits: false, reason: 'architecture_unsupported', detail: 'mixtral' });
    expect(localModelFit(unnamed, device(43))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
    // What the row names stands.
    expect(localModelFit(model, device(43, other))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
  });
});

describe('localModelFit — the memory the person gives the experts', () => {
  const held = { fits: true, backend: 'cpu' };
  const fromDisk = { ...held, readsFromDisk: true };
  const fitWith = (expertMemory: string | number | undefined, grantGib: number, extra: Partial<LocalCpuSupport> = {}) =>
    localModelFit(model, device(grantGib, { ...extra, ...(expertMemory !== undefined ? { expertMemory } : {}) }));

  it.each([undefined, '', 'auto', ' Auto '])('%j holds all of the model where it fits, and else reads from disk', (setting) => {
    expect(fitWith(setting, 44)).toEqual(held);
    expect(fitWith(setting, 6)).toEqual(fromDisk);
  });

  it('regression: `all` is never read from disk, so it is refused where it does not fit whole', () => {
    expect(fitWith('all', 44)).toEqual(held);
    expect(fitWith('ALL', 43)).toEqual(refused);
    // Known before the download too.
    expect(fitWith('all', 43, { expertSizes: {} })).toEqual(refused);
  });

  it('regression: a stated size is always read from disk, and the rest of the model must fit beside it', () => {
    expect(fitWith('10GiB', 44)).toEqual(fromDisk);
    // 4 GiB are not experts.
    expect(fitWith('10GiB', 14)).toEqual(fromDisk);
    expect(fitWith('10GiB', 13.9)).toEqual(refused);
    expect(fitWith(10 * GIB, 14)).toEqual(fromDisk);
  });

  it('regression: a stated size below the least the experts can be read through is refused, as the engine refuses it', () => {
    expect(fitWith('2GiB', 44)).toEqual(fromDisk);
    expect(fitWith('1.9GiB', 44)).toEqual(refused);
  });

  it('a stated size before the download: from disk where all of the model would fit, and else not known', () => {
    expect(fitWith('10GiB', 44, { expertSizes: {} })).toEqual(fromDisk);
    expect(fitWith('10GiB', 43, { expertSizes: {} })).toEqual({ ...held, readsFromDisk: 'unknown' });
  });

  it('regression: one the engine cannot read counts as auto: the engine says what is wrong with it', () => {
    for (const setting of ['plenty', '24G', '-1GiB', '0', '1.2.3MiB', '24GiB please']) {
      expect(fitWith(setting, 44), setting).toEqual(held);
      expect(fitWith(setting, 6), setting).toEqual(fromDisk);
    }
  });

  it('regression: says nothing of a model without experts, or on a host that cannot read them from disk', () => {
    const dense = { ...model, ref: 'local/bfi/dense', requires: { ...model.requires, architecture: 'qwen3' } };
    expect(localModelFit(dense, device(44, { expertMemory: '10GiB' }))).toEqual(held);
    expect(fitWith('10GiB', 44, { pagesExperts: false })).toEqual(held);
  });
});
