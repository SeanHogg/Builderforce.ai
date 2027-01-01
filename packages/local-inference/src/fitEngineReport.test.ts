import { describe, expect, it } from 'vitest';
import { localModelFit, type EngineFitReport, type LocalCpuSupport, type LocalDeviceSupport } from './fit.js';

/** The fit by the engine's header-derived plan (`LocalCpuSupport.fitReports`): dense, LoRA,
 *  recurrent and paged-MoE rows decided by the load's own figures, with the row's estimate as
 *  the fallback while no report can be obtained. */
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;
const REF = 'local/bfi/tenant-x';
const FAMILIES = ['qwen3', 'qwen3moe', 'qwen35'];

/** A dense tenant row whose pre-download estimate (twice the file, 2 GiB floor) is deliberately
 *  unlike the file's real plan, so a test tells which one decided. */
const row = {
  ref: REF,
  bytes: 3 * GIB,
  requires: { architecture: 'qwen3', minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 64 * GIB } },
};

const report = (over: Partial<EngineFitReport> = {}): EngineFitReport => ({
  device: 'cpu',
  architecture: 'qwen3',
  kvDtype: 'f32',
  fits: true,
  needBytes: 5 * GIB,
  budgetBytes: 16 * GIB,
  contextTokens: 30_000,
  breakdown: { weightsBytes: 3 * GIB, kvCacheBytes: GIB, recurrentStateBytes: 0, workingSetBytes: 256 * MIB, stepBytes: 0 },
  ...over,
});

/** A PC with 32 GiB, the engine granted 16, that read the files it was given reports of. */
function device(fitReports: Readonly<Record<string, EngineFitReport>>, extra: Partial<LocalCpuSupport> = {}): LocalDeviceSupport {
  const cpu: LocalCpuSupport = {
    supported: true,
    simd: true,
    threads: 8,
    kvBudgetBytes: GIB,
    maxMemoryBytes: 16 * GIB,
    deviceMemoryBytes: 32 * GIB,
    architectures: FAMILIES,
    pagesExperts: true,
    expertSizes: {},
    fitReports,
    ...extra,
  };
  return { supported: false, f16: false, maxBufferBytes: 0, backends: { cpu } };
}

describe('localModelFit — the engine’s header-derived plan', () => {
  it('a dense model fits by its file’s plan where the row’s estimate would refuse, and names the plan', () => {
    // The estimate refuses: the declared floor (64 GiB) is over the device. The file says 5 GiB.
    const plan = report();
    expect(localModelFit(row, device({ [REF]: plan }))).toEqual({ fits: true, backend: 'cpu', engineFit: plan });
  });

  it('a dense model is refused by its file’s plan where the row’s estimate would fit, with the load’s own words', () => {
    const small = { ...row, requires: { ...row.requires, cpu: { minDeviceMemoryBytes: 2 * GIB } } };
    const plan = report({ fits: false, needBytes: 20 * GIB, detail: '20 bytes of weights, K/V and working set are over this host’s 16 for the CPU backend' });
    expect(localModelFit(small, device({ [REF]: plan }))).toEqual({ fits: false, reason: 'memory_insufficient', detail: plan.detail, engineFit: plan });
    // And a plan that fits the engine but not this host’s ceiling.
    expect(localModelFit(small, device({ [REF]: report({ needBytes: 17 * GIB }) }))).toMatchObject({ fits: false, reason: 'memory_insufficient' });
  });

  it('a LoRA adapter row is judged by the plan of its base’s file with the adapter merged', () => {
    const adapter = {
      ...row,
      ref: 'local/bfi/tenant-a1',
      bytes: 3 * GIB + 100 * MIB,
      source: { kind: 'tenant' as const, artifactId: 'a1', files: ['adapter_model.safetensors', 'adapter_config.json'], adapterOf: 'base', baseRef: REF },
    };
    const plan = report({ breakdown: { weightsBytes: 3 * GIB, kvCacheBytes: GIB, recurrentStateBytes: 0, workingSetBytes: 256 * MIB, stepBytes: 0, loraAdapterBytes: 100 * MIB, loraMergeBytes: 2 * GIB }, needBytes: 7 * GIB });
    expect(localModelFit(adapter, device({ [adapter.ref]: plan }))).toEqual({ fits: true, backend: 'cpu', engineFit: plan });
    expect(localModelFit(adapter, device({ [adapter.ref]: { ...plan, needBytes: 17 * GIB } }))).toMatchObject({ fits: false, reason: 'memory_insufficient' });
  });

  it('a recurrent model fits by its state, and is refused in the load’s words when it cannot serve', () => {
    const hybrid = { ...row, requires: { ...row.requires, architecture: 'qwen35' } };
    const plan = report({ architecture: 'qwen35', breakdown: { weightsBytes: 3 * GIB, kvCacheBytes: MIB, recurrentStateBytes: 512 * MIB, workingSetBytes: 256 * MIB, stepBytes: 0 } });
    expect(localModelFit(hybrid, device({ [REF]: plan }))).toEqual({ fits: true, backend: 'cpu', engineFit: plan });
    const noRoom = report({ architecture: 'qwen35', fits: false, contextTokens: 0, detail: '128 bytes of recurrent state exceed kvBudgetBytes (127)' });
    expect(localModelFit(hybrid, device({ [REF]: noRoom }))).toEqual({ fits: false, reason: 'memory_insufficient', detail: noRoom.detail, engineFit: noRoom });
  });

  it('a paged mixture-of-experts model says it reads from disk; resident and refused placements say their own', () => {
    const moe = { ...row, requires: { ...row.requires, architecture: 'qwen3moe' } };
    const experts = { totalBytes: 40 * GIB, memoryBytes: 40 * GIB, tokenBytes: GIB, minBudgetBytes: 2 * GIB };
    const paged = report({ architecture: 'qwen3moe', needBytes: 10 * GIB, experts: { ...experts, placement: 'disk', budgetBytes: 4 * GIB } });
    expect(localModelFit(moe, device({ [REF]: paged }))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true, engineFit: paged });
    const resident = report({ architecture: 'qwen3moe', experts: { ...experts, placement: 'memory' } });
    expect(localModelFit(moe, device({ [REF]: resident }))).toEqual({ fits: true, backend: 'cpu', engineFit: resident });
    const refused = report({ architecture: 'qwen3moe', fits: false, experts: { ...experts, placement: 'refused' } });
    expect(localModelFit(moe, device({ [REF]: refused }))).toMatchObject({ fits: false, reason: 'memory_insufficient' });
  });

  it('a paged model whose stated need is over the grant still fits: the paged share is handed back under pressure', () => {
    // The engine's `fits` already sized the placement; needBytes over maxMemoryBytes is not a refusal here.
    const moe = { ...row, requires: { ...row.requires, architecture: 'qwen3moe' } };
    const experts = { totalBytes: 40 * GIB, memoryBytes: 40 * GIB, tokenBytes: GIB, minBudgetBytes: 2 * GIB };
    const paged = report({ architecture: 'qwen3moe', needBytes: 20 * GIB, experts: { ...experts, placement: 'disk', budgetBytes: 4 * GIB } });
    expect(localModelFit(moe, device({ [REF]: paged }))).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true, engineFit: paged });
  });

  it('an engine refusal is never turned into a fit, however small the stated need', () => {
    const refused = report({ fits: false, needBytes: GIB, detail: 'cpu_memory_exceeded: the experts cannot run in what the room leaves them' });
    expect(localModelFit(row, device({ [REF]: refused }))).toEqual({ fits: false, reason: 'memory_insufficient', detail: refused.detail, engineFit: refused });
  });

  it('a model the GPU holds is judged by the GPU alone: the CPU plan never enters', () => {
    const plan = report();
    const withGpu = device({ [REF]: plan });
    const gpuDevice: LocalDeviceSupport = {
      ...withGpu,
      supported: true,
      f16: true,
      maxBufferBytes: 8 * GIB,
      backends: { ...withGpu.backends, webgpu: { supported: true, maxBufferBytes: 8 * GIB, f16: true, architectures: FAMILIES } },
    };
    expect(localModelFit(row, gpuDevice)).toEqual({ fits: true, backend: 'webgpu' });
  });

  it('a family the engine does not load is refused by family, report or none; a row naming none takes the file’s', () => {
    const other = { ...row, requires: { ...row.requires, architecture: 'mixtral' } };
    expect(localModelFit(other, device({ [REF]: report({ architecture: 'mixtral' }) }))).toEqual({
      fits: false,
      reason: 'architecture_unsupported',
      detail: 'mixtral',
    });
    const unnamed = { ...row, requires: { minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 2 * GIB } } };
    expect(localModelFit(unnamed, device({ [REF]: report({ architecture: 'mixtral' }) }))).toEqual({
      fits: false,
      reason: 'architecture_unsupported',
      detail: 'mixtral',
    });
  });
});

describe('localModelFit — without a report (the engine predates `fit`, or the file is not here)', () => {
  it('the row’s estimate decides, as it always did', () => {
    // The same row the plan above fits is refused by its 64 GiB declared floor.
    expect(localModelFit(row, device({}))).toEqual({ fits: false, reason: 'memory_insufficient' });
    const noField = device({});
    delete noField.backends!.cpu!.fitReports;
    expect(localModelFit(row, noField)).toEqual({ fits: false, reason: 'memory_insufficient' });
    const small = { ...row, requires: { ...row.requires, cpu: { minDeviceMemoryBytes: 2 * GIB } } };
    expect(localModelFit(small, device({}))).toEqual({ fits: true, backend: 'cpu' });
  });
});
