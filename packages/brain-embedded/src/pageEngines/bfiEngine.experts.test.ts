import { afterEach, describe, expect, it, vi } from 'vitest';
import { BFI_ENGINE_BASE_URL, localCatalogModel, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { BONSAI, fakeBfi, fakeStore, gpu, roomyCpu, streaming } from '../test/fakeBfi';
import { createBfiBackendAdvisor } from './bfiBackendAdvisor';
import { createBfiEngine, type BfiEngineOptions } from './bfiEngine';
import { bfiError } from './bfiErrors';
import { pageEnginesFetch } from './fetchShim';

/** The model file's path and the experts' memory on their way to the engine, and what it says of the experts. */
const REF = `local/bfi/${BONSAI}`;
const FILE = '/models/bonsai.gguf';

afterEach(() => {
  vi.restoreAllMocks();
});

const SIZES = { architecture: 'qwen3moe', totalBytes: 40, memoryBytes: 50, tokenBytes: 4, minBudgetBytes: 8, stepBytes: 2, contextTokens: 21_000 };
/** The GPU, and a CPU engine that lists its families, as every one with experts does. */
const device: LocalDeviceSupport = { ...gpu, backends: { cpu: { ...roomyCpu, architectures: ['qwen3', 'qwen3moe'] } } };

/** The load of one answered turn. `moe`: the engine finds experts in the model's file. */
async function answered({ wasm, info, moe, ...options }: Partial<BfiEngineOptions> & { wasm?: true; info?: object; moe?: true } = {}) {
  const { module, instance } = fakeBfi(streaming);
  if (moe || options.expertMemory !== undefined) module.BfiEngine.support = async () => device;
  if (moe) options.expertSizes = async () => ({ [REF]: SIZES });
  if (wasm) module.wasm = wasm;
  if (info) instance.load.mockResolvedValue({ arch: 'qwen3moe', contextTokens: 8192, vocab: 1, params: 1, ...info });
  const store = fakeStore([REF]);
  store.open.mockResolvedValue({ stream: new ReadableStream<Uint8Array>(), bytes: 42, path: FILE });
  const engine = createBfiEngine({ loadBfi: async () => module, store, ...options });
  const body = JSON.stringify({ model: BONSAI, messages: [{ role: 'user', content: 'x' }], stream: true });
  const response = await pageEnginesFetch([engine])(`${BFI_ENGINE_BASE_URL}/v1/chat/completions`, { method: 'POST', body });
  await response.text();
  expect(response.status).toBe(200);
  return instance.load.mock.calls[0]!;
}

describe('bfi engine — a model file on this machine', () => {
  it.each(['24GiB', 'all'])('regression: a native engine is loaded with the file\'s path and the memory chosen for its experts (%s)', async (expertMemory) => {
    const load = await answered({ moe: true, expertMemory });
    expect(load[1]).toBe(42);
    expect(load[3]).toMatchObject({ modelPath: FILE, expertMemory });
  });

  it('regression: a model with experts is loaded with a q8_0 conversation, and another as before', async () => {
    expect((await answered({ moe: true }))[3]).toMatchObject({ kvDtype: 'q8_0' });
    expect((await answered())[3]).toMatchObject({ kvDtype: 'f32' });
  });

  it('regression: a setting the engine cannot read reaches it for a model with experts, and stops no other', async () => {
    expect((await answered({ moe: true, expertMemory: 'plenty' }))[3]).toMatchObject({ expertMemory: 'plenty' });
    const dense = (await answered({ expertMemory: 'plenty' }))[3];
    expect(dense).toMatchObject({ modelPath: FILE });
    expect(dense).not.toHaveProperty('expertMemory');
  });

  it('regression: the default says nothing, so the engine\'s own BFI_EXPERT_MEMORY still counts', async () => {
    for (const expertMemory of [undefined, 'auto', '']) {
      expect((await answered({ moe: true, ...(expertMemory !== undefined ? { expertMemory } : {}) }))[3]).not.toHaveProperty('expertMemory');
    }
  });

  it('regression: the wasm is loaded without them', async () => {
    const options = (await answered({ wasm: true, moe: true, expertMemory: '24GiB' }))[3] ?? {};
    expect(options).not.toHaveProperty('modelPath');
    expect(options).not.toHaveProperty('expertMemory');
  });

  it('regression: what the engine says of the experts is told before the model serves', async () => {
    const told: unknown[] = [];
    const experts = { memory: 'paged', fileBytes: 40, budgetBytes: 10 };
    await answered({ info: { experts }, onLoaded: (info) => told.push(info.experts), onServing: (backend) => told.push(backend) });
    expect(told).toEqual([experts, 'webgpu', undefined]);
  });
});

describe('bfi engine — support for experts read from disk', () => {
  const cpuOf = async (wasm: boolean, options: Partial<BfiEngineOptions> = {}) => {
    const { module } = fakeBfi(streaming);
    module.BfiEngine.support = async () => device;
    if (wasm) module.wasm = true;
    return (await createBfiEngine({ loadBfi: async () => module, store: fakeStore([REF]), ...options }).support()).backends?.cpu;
  };

  it('regression: a native engine\'s record has it, and the wasm\'s does not', async () => {
    expect((await cpuOf(false))?.pagesExperts).toBe(true);
    expect(await cpuOf(true)).not.toHaveProperty('pagesExperts');
  });

  it('regression: a native engine\'s record has the expert sizes of the catalog and of the host\'s own rows', async () => {
    const own = { ...localCatalogModel(REF)!, ref: 'local/bfi/tenant-moe' };
    const sizes = { [own.ref]: SIZES };
    const expertSizes = vi.fn(async () => sizes);
    expect((await cpuOf(false, { rows: () => [own], expertSizes }))?.expertSizes).toEqual(sizes);
    expect(expertSizes).toHaveBeenCalledWith(expect.arrayContaining([own, expect.objectContaining({ ref: REF })]));
    expect(await cpuOf(true, { expertSizes })).not.toHaveProperty('expertSizes');
    expect(expertSizes).toHaveBeenCalledTimes(1);
  });
});

describe('bfi engine — the window of a downloaded tenant model with experts, before its first load', () => {
  /** What the probe, which local-first routing reads, says of a tenant's GLM on a PC without a GPU. */
  const windowOf = async (options: Partial<BfiEngineOptions>, wasm = false) => {
    const { kv: _kv, ...base } = localCatalogModel(REF)!;
    const glm = { ...base, ref: 'local/bfi/tenant-glm', model: 'tenant-glm', contextTokens: 131_072, requires: { ...base.requires, architecture: 'glm4moe' } };
    const { module } = fakeBfi(streaming);
    module.BfiEngine.support = async () => ({ ...gpu, supported: false, backends: { cpu: { ...roomyCpu, architectures: ['qwen3', 'glm4moe'] } } });
    if (wasm) module.wasm = true;
    // `supportFromEngine`: without it the record is the engine's only once a catalog model is downloaded too.
    const host = { loadBfi: async () => module, store: fakeStore([glm.ref]), rows: () => [glm], supportFromEngine: true };
    const probe = await createBfiEngine({ ...host, ...options }).probe();
    return probe?.models.map(({ ref, contextTokens }) => ({ ref, contextTokens }));
  };
  const expertSizes = async () => ({ 'local/bfi/tenant-glm': { ...SIZES, architecture: 'glm4moe' } });

  it('regression: is the engine\'s own number, not the floor of 2,048 tokens', async () => {
    expect(await windowOf({ expertSizes })).toEqual([{ ref: 'local/bfi/tenant-glm', contextTokens: 21_000 }]);
  });

  it('regression: stays at the floor where the engine read no file: an older addon, and the browser\'s wasm', async () => {
    expect(await windowOf({})).toEqual([{ ref: 'local/bfi/tenant-glm', contextTokens: 2_048 }]);
    expect(await windowOf({ expertSizes }, true)).toEqual([{ ref: 'local/bfi/tenant-glm', contextTokens: 2_048 }]);
  });
});

describe('bfi engine — a setting the engine refuses', () => {
  it('regression: is told in the engine\'s own words, as any other failed load', () => {
    const words = 'expertMemory="plenty" is not auto, all or a size such as 24GiB';
    expect(bfiError(new Error(`load_failed: ${words}`))).toMatchObject({ status: 503, code: 'bfi_load_failed', message: expect.stringContaining(words) });
  });
});

describe('bfi backend advisor — a model read from disk', () => {
  it('regression: placing it on the CPU by plan keeps what the fit said', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const base = localCatalogModel(REF)!;
    const experts = { architecture: 'qwen3', totalBytes: base.bytes, memoryBytes: base.bytes, tokenBytes: 1, minBudgetBytes: 1, stepBytes: 0, contextTokens: 8_192 };
    // Room for the KV cache and the working set, and not for the experts.
    const cpu = { ...roomyCpu, pagesExperts: true, expertSizes: { [REF]: experts }, maxMemoryBytes: roomyCpu.kvBudgetBytes! + 2 ** 28 + 2 ** 20 };
    const advisor = createBfiBackendAdvisor({ controller: { cpuOnly: true } });
    const body = { model: BONSAI, messages: [{ role: 'user' as const, content: 'x' }], stream: true };
    const { fit } = await advisor.place(base, { ...gpu, backends: { cpu } }, body, async () => 100_000);
    expect(fit).toEqual({ fits: true, backend: 'cpu', readsFromDisk: true });
  });
});
