/**
 * Our transformer — the native `bfi` engine compiled to WebAssembly over WebGPU, or over the CPU
 * where there is no GPU (`bfi-web`, PRD 34 §3.1) — as a page engine answering the `bfi`
 * runtime's chat route. The backend is the fit's: `localModelFit` offers a Bonsai row on
 * WebGPU when the adapter fits it, else on the engine's CPU backend when the device has
 * the memory, and the engine opens exactly that backend (`create({ backend })`) — the
 * probe's predicted context and the load always agree.
 *
 * The wasm package is vendored by the host, so this adapter takes its loader as a
 * dependency (`loadBfi`) rather than importing it: brain-embedded compiles and tests
 * without it, and a host that never offers `bfi` never fetches the wasm.
 *
 * The host owns download and cache (the `hf-file` model store); `bfi` only ever reads
 * weights the store already holds. A probe looks in the store FIRST and answers null
 * without loading the wasm when no Bonsai file is there; a chat call for a model that is
 * not downloaded is a 503 before anything streams. `tools` is honoured for every model —
 * `bfi` grammar-constrains the call.
 *
 * The window a probe reports is the one the engine will SERVE: `bfi` sizes its KV cache
 * to the device (a 2 GiB budget, f16 when the adapter has `shader-f16`), so Bonsai 8B's
 * trained 65,536 tokens become ~14k in a browser; on the CPU an f32 cache under 512 MiB
 * (Bonsai 1.7B ≈ 2.3k), or a q8_0 one for a model with experts (`bfiKvPlan.ts`). Before a load that is
 * `BfiEngine.contextFor` over the row's KV shape — the engine's own formula, never a
 * copy of it — and after one it is what the load actually allocated.
 *
 * This engine always runs in a WORKER — a page's dedicated Web Worker (`bfiWorker.ts`,
 * every host's page, the editor's webview included) or the editor host's
 * `worker_threads` worker (`hostBfi/worker.ts`). A wasm trap poisons the realm's
 * instance, so `onTrap` reports it and the host starts a fresh worker. Every load,
 * eviction and stream runs through ONE queue (`engineQueue.ts`).
 */

import {
  BFI_ENGINE_BASE_URL,
  formatLocalModelRef,
  localCatalogFor,
  localCatalogModel,
  localModelFit,
  type ExpertSizes,
  type LocalBackend,
  type LocalCatalogModel,
  type LocalDeviceSupport,
} from '@seanhogg/builderforce-local-inference';
import { createBfiBackendAdvisor, type BfiBackendAdvisor } from './bfiBackendAdvisor';
import { bfiChunks, type BfiCrashes } from './bfiChunks';
import { jsonWarmupMessages } from '../onDevice/taskPrompts';
import { BFI_PREWARM_REF } from './prewarm';
import { kvCompatibilityOf, planBfiLoad, type BfiLoadOptions } from './bfiKvPlan';
import { bfiLoadSource, chosenExpertMemory } from './bfiLoadSource';
import { predictedContext } from './bfiContext';
import { GpuOpenTimeoutError, createWithinLimit, freeBfiEngine } from './bfiCreate';
import { cpuRetryIsOurs, createGpuRefusals, gpuFailureCode, reportCpuMove } from './bfiCpuRetry';
import { bfiError, crashError, gpuLoadError, unfitError } from './bfiErrors';
import type { BfiEngineInstance, BfiModelInfo, BfiModule } from './bfiModule';
import { releasing } from './bfiStreams';
import { BFI_UNSUPPORTED, anyBfiModelDownloaded, bfiSupportWithoutWasm, downloadedRefs, restrictBackends, withDeviceMemory, withExpertPaging, withGpuRefused } from './bfiSupport';
import { catalogProbe } from './catalogProbe';
import { reportPageEngineFailure } from './engineFailure';
import { createEngineQueue } from './engineQueue';
import type { HfModelStore } from './hfModelStore';
import { isWasmTrap } from './remote/engineWorker';
import {
  PageEngineError,
  abortReason,
  codedMessage,
  errorMessage,
  memoizedProbe,
  type ChatCompletionChunk,
  type ChatCompletionsRequest,
  type PageEngine,
} from './types';

export type { BfiContextShape, BfiEngineInstance, BfiEngineStatic, BfiExpertsInfo, BfiModelInfo, BfiModule } from './bfiModule';

export interface BfiPageEngine extends PageEngine {
  /** The device's support record for the PICKER — every backend, whether or not this
   *  host serves it (`backends` restricts the probe and the chat only). */
  support(): Promise<LocalDeviceSupport>;
}

export interface BfiEngineOptions {
  /** Loads the vendored `bfi-web` module (a dynamic import of its URL, in a host). */
  loadBfi: () => Promise<BfiModule>;
  store: Pick<HfModelStore, 'status' | 'open'>;
  /** The device's RAM where the engine cannot read it itself — a Node host passes
   *  `os.totalmem()`; a page leaves it to `navigator.deviceMemory`. */
  deviceMemoryBytes?: number;
  /** The backends this host SERVES `bfi` on (default both): the probe and the chat. The
   *  editor's webview worker serves `['webgpu']`, so CPU decoding never runs beside the
   *  chat UI; the extension host's worker serves both on the native addon (its GPU is
   *  native wgpu) and `['cpu']` on the wasm fallback. `support()` — the picker's record
   *  — is never restricted. */
  backends?: readonly LocalBackend[];
  /** A wasm trap poisoned the instance: the host terminates this worker and starts a
   *  fresh one (`serveEngineWorker`'s `fatal`). A native engine's panic arrives the same
   *  way (`@seanhogg/bfi-node` raises it as a `RuntimeError`). */
  onTrap?: (error: unknown) => void;
  /** The engine's own `support()` is cheap here — a native addon (`@seanhogg/bfi-node`)
   *  has no wasm to compile — so it answers the picker and the probe even before any
   *  model is downloaded, and the record is the real device's (its GPU, its RAM). */
  supportFromEngine?: boolean;
  /** Prefer native CPU for cached Bonsai startup on hosts where GPU initialization dominates. */
  preferCpuStartup?: boolean;
  /** Which backend a model that fits BOTH runs on (default: the adaptive controller's plan,
   *  tuned by the online learner — `bfiBackendAdvisor.ts`). */
  advisor?: BfiBackendAdvisor;
  /** Called after placement (including CPU retries), cleared when the stream releases its slot. */
  onServing?: (backend: LocalBackend | undefined) => void;
  /** Called with what the engine says of each model it loaded, before that model serves. */
  onLoaded?: (info: BfiModelInfo) => void;
  /** The memory the person gives a mixture-of-experts model's experts, for the fit and a native engine's load (`chosenExpertMemory`). */
  expertMemory?: BfiLoadOptions['expertMemory'];
  /** What the experts of the downloaded ones of `rows` take, by ref, for the fit (`createExpertSizeReader`). A native engine's host only. */
  expertSizes?: (rows: readonly LocalCatalogModel[]) => Promise<Readonly<Record<string, ExpertSizes>>>;
  /** How long an engine may take to open its device, awake (default `BFI_ENGINE_CREATE_TIMEOUT_MS`).
   *  Loading a model's weights is not limited. */
  createTimeoutMs?: number;
  /** The GPU refused a model for as long as this engine lives (`LocalDeviceSupport.gpuRefused`): for a host whose
   *  picker reads its support record somewhere else than from this engine. */
  onGpuRefused?: (ref: string) => void;
  ttlMs?: number;
  now?: () => number;
  /** Rows beyond the static catalog this engine serves — the tenant's own models in the host's
   *  store (`storedTenantRows`). Read per call. A LoRA adapter row loads over its base: the
   *  store's `open` answers the base GGUF plus `loraAdapter`, passed to `load` as is. */
  rows?: () => readonly LocalCatalogModel[];
}

export function createBfiEngine(options: BfiEngineOptions): BfiPageEngine {
  /** The row a ref names: the static catalog, then the host's extra rows. */
  const rowOf = (ref: string): LocalCatalogModel | undefined =>
    localCatalogModel(ref) ?? options.rows?.().find((row) => row.ref === ref);
  /** The extra rows a probe may offer (a LoRA adapter's `status` is ready only with its base). */
  const servableExtraRows = (): LocalCatalogModel[] => (options.rows?.() ?? []).filter((row) => row.runtime === 'bfi');
  const offeredRows = (): LocalCatalogModel[] => [...localCatalogFor('bfi'), ...servableExtraRows()];
  const backends = options.backends ?? (['webgpu', 'cpu'] as const);
  let module: Promise<BfiModule> | undefined;
  /** Set when a trap poisoned the current module; cleared when a fresh one loads. */
  let poisoned = false;
  const crashes: BfiCrashes = new Set();
  const bfi = (): Promise<BfiModule> => {
    if (!module) {
      poisoned = false;
      const loading = options.loadBfi();
      module = loading;
      // A failed load is not kept: the next call (a retry after going online) tries again.
      loading.catch(() => {
        if (module === loading) module = undefined;
      });
    }
    return module;
  };

  /** The engine per backend, and the ONE model resident across them. */
  const engines = new Map<LocalBackend, BfiEngineInstance>();
  let resident: { ref: string; backend: LocalBackend; compat: string } | undefined;
  const advisor = options.advisor ?? createBfiBackendAdvisor({
    preferCpuStartup: () => !!options.preferCpuStartup && resident?.backend !== 'webgpu',
  });
  const queue = createEngineQueue();
  // What each load actually allocated — the probe's answer once a model has been loaded.
  const served = new Map<string, number>();
  // The models the GPU refused are part of the support record, so the fit, the probe and the picker's
  // badge all put them on the CPU. One it may take again later is not in the picker's.
  const refusals = createGpuRefusals(options.onGpuRefused, options.now);
  /** The GPU did not open in time: this page engine does not ask for it again. That lasts as long as its
   *  worker, which stops after a few idle minutes; the next worker tries the GPU afresh. */
  let gpuStuck = false;
  /** Why the GPU last went away, until an engine opens on it again. */
  let gpuLost: string | undefined;

  /** A trap: drop every cached piece (the module, the engines, the probe), end what is
   *  streaming, and tell the host — which replaces this worker. */
  const trapped = (error: unknown): boolean => {
    if (!isWasmTrap(error)) return false;
    if (poisoned) return true;
    poisoned = true;
    module = undefined;
    for (const engine of engines.values()) {
      try {
        engine.dispose?.();
      } catch (e) {
        reportPageEngineFailure('bfi', 'unload', e);
      }
    }
    engines.clear();
    resident = undefined;
    prober.invalidate();
    reportPageEngineFailure('bfi', 'trap', error);
    const failure = crashError(error);
    for (const end of [...crashes]) end(failure);
    options.onTrap?.(error);
    return true;
  };

  const dropGpuEngine = (): void => {
    const gpu = engines.get('webgpu');
    engines.delete('webgpu');
    if (resident?.backend === 'webgpu') resident = undefined;
    if (gpu) freeBfiEngine(gpu);
    prober.invalidate();
  };

  const mapError = (e: unknown): unknown => {
    if (trapped(e)) return crashError(e);
    // Re-probe a lost device against the current device record.
    if (errorMessage(e).startsWith('webgpu_unavailable')) {
      gpuLost = errorMessage(e);
      dropGpuEngine();
    }
    return bfiError(e);
  };

  const toEngineError = (e: unknown): PageEngineError => {
    const mapped = mapError(e);
    if (mapped instanceof PageEngineError) return mapped;
    reportPageEngineFailure('bfi', 'load', e);
    return new PageEngineError(503, 'bfi_engine_unavailable', errorMessage(e));
  };

  // With nothing downloaded the picker's support read must not compile the wasm: the
  // record comes from what the realm can read itself — unless the engine's own read is
  // cheap (`supportFromEngine`). A module that will not load (or a support read that
  // throws) is "this device cannot run bfi" — with the reason reported, not dropped.
  const support = async (): Promise<LocalDeviceSupport> => {
    try {
      if (!options.supportFromEngine && !(await anyBfiModelDownloaded(options.store))) {
        return withGpuRefused(await bfiSupportWithoutWasm(options.deviceMemoryBytes), refusals.forGood);
      }
      const { BfiEngine, wasm } = await bfi();
      const device = withDeviceMemory(await BfiEngine.support(), options.deviceMemoryBytes);
      const sizesOf = async () => (await options.expertSizes?.(offeredRows())) ?? {};
      return withGpuRefused(wasm ? device : await withExpertPaging(device, sizesOf, options.expertMemory), refusals.forGood);
    } catch (e) {
      reportPageEngineFailure('bfi', 'support', e);
      return BFI_UNSUPPORTED;
    }
  };
  /** What THIS host serves — the probe's and the chat's record. */
  const servable = async (): Promise<LocalDeviceSupport> =>
    withGpuRefused(restrictBackends(await support(), gpuStuck ? backends.filter((backend) => backend !== 'webgpu') : backends), refusals.forNow());

  /** `row` resident on `backend`. Called holding the queue, so nothing else loads, evicts
   *  or streams meanwhile; a model resident on another backend (or another model on this
   *  one) is unloaded first. */
  const residentEngine = async (row: LocalCatalogModel, backend: LocalBackend, device: LocalDeviceSupport): Promise<BfiEngineInstance> => {
    const current = engines.get(backend);
    // Reused only while the prefix cache's identity is unchanged (`bfiKvPlan.ts`); otherwise reload, which starts a fresh cache.
    const compat = kvCompatibilityOf(row, backend, device).key;
    if (current && resident?.ref === row.ref && resident.backend === backend && resident.compat === compat) return current;
    if (resident) {
      const previous = engines.get(resident.backend);
      resident = undefined;
      try {
        previous?.unload();
      } catch (e) {
        reportPageEngineFailure('bfi', 'unload', e);
      }
    }
    let engine = engines.get(backend);
    if (!engine) {
      engine = await createWithinLimit(await bfi(), backend, options.createTimeoutMs).catch((e: unknown) => {
        if (e instanceof GpuOpenTimeoutError) {
          gpuStuck = true;
          reportPageEngineFailure('bfi', 'load', e);
        }
        throw e;
      });
      engines.set(backend, engine);
      if (backend === 'webgpu') gpuLost = undefined;
    }
    // A tenant LoRA adapter row opens as its base GGUF plus `loraAdapter` (`bfiLoadSource.ts`).
    const from = await bfi();
    const source = bfiLoadSource(await options.store.open(row.ref), planBfiLoad(row, backend, device), from, chosenExpertMemory(row.ref, device));
    let info: BfiModelInfo;
    try {
      info = await engine.load(source.stream, source.bytes, undefined, source.options);
    } finally {
      source.cancel();
    }
    options.onLoaded?.(info);
    resident = { ref: row.ref, backend, compat };
    if (backend === 'webgpu' && !info.fallback) refusals.taken(row.ref);
    if (info.fallback) {
      // The engine itself moved to the CPU: it is the CPU's engine now, and the next turn finds it there.
      const { code, detail } = info.fallback;
      const why = `${code}: ${detail}`;
      const refusal = bfiError(new Error(why));
      // Only a code the chat words is kept for the later refusals: any other would hide the fit's own reason.
      refusals.add(row.ref, code, refusal instanceof PageEngineError ? refusal.message : undefined);
      prober.invalidate();
      reportCpuMove(code, why);
      engines.delete(backend);
      const idle = engines.get('cpu');
      if (idle) freeBfiEngine(idle);
      engines.set('cpu', engine);
      resident = { ref: row.ref, backend: 'cpu', compat: kvCompatibilityOf(row, 'cpu', device).key };
    }
    if (info.contextTokens > 0 && served.get(row.ref) !== info.contextTokens) {
      served.set(row.ref, info.contextTokens);
      prober.invalidate();
    }
    return engine;
  };

  const prober = memoizedProbe('bfi', async () => {
    // Look in the store first: with nothing downloaded the wasm is never loaded.
    const extra = servableExtraRows();
    const ready = await downloadedRefs(options.store, offeredRows().map((row) => row.ref));
    if (ready.size === 0) return null;
    const device = await servable();
    const { BfiEngine } = await bfi();
    return catalogProbe(
      'bfi',
      BFI_ENGINE_BASE_URL,
      device,
      async (row) => ready.has(row.ref),
      (row, backend) => served.get(row.ref) ?? predictedContext(BfiEngine, row, device, backend),
      extra,
    );
  }, options);

  // A real turn can cancel the optional GPU prime, including while the weights are loading.
  let warming: AbortController | undefined;
  async function* prewarm(row: LocalCatalogModel, primeGpu: boolean, signal?: AbortSignal): AsyncGenerator<ChatCompletionChunk> {
    if (resident || queue.busy()) return;
    const controller = new AbortController();
    warming = controller;
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
    let release: (() => void) | undefined;
    try {
      release = await queue.acquire(signal);
      const device = await servable();
      if (controller.signal.aborted) return;
      const cpu = options.preferCpuStartup && row.ref === BFI_PREWARM_REF
        ? localModelFit(row, restrictBackends(device, ['cpu'])) : undefined;
      const fit = cpu?.fits ? cpu : localModelFit(row, device);
      if (!fit.fits) throw unfitError(fit.reason);
      const live = await residentEngine(row, fit.backend, device).catch((e: unknown) => { throw toEngineError(e); });
      if (!primeGpu || controller.signal.aborted || engines.get('webgpu') !== live) return;
      // Compile the JSON path without invoking the advisor or reporting a serving turn.
      const request = JSON.stringify({
        model: row.model, messages: jsonWarmupMessages(),
        temperature: 0, stream: true, max_tokens: 1, response_format: { type: 'json_object' },
      });
      for await (const _ of bfiChunks(live, request, controller.signal, mapError, crashes)) {
        // Consume privately. The worker sends only the completion frame.
      }
    } catch (e) {
      if (!controller.signal.aborted) throw e;
    } finally {
      warming = undefined;
      signal?.removeEventListener('abort', cancel);
      release?.();
    }
  }

  async function chatCompletions(
    body: ChatCompletionsRequest,
    signal?: AbortSignal,
  ): Promise<AsyncIterable<ChatCompletionChunk>> {
    const row = rowOf(formatLocalModelRef('bfi', typeof body.model === 'string' ? body.model : ''));
    if (!row) throw new PageEngineError(404, 'local_model_not_found');
    if ((await options.store.status(row.ref)) !== 'ready') throw new PageEngineError(503, 'model_not_downloaded');
    if (signal?.aborted) throw abortReason(signal);
    if (body.bfi_prewarm === true && body.messages === undefined) return prewarm(row, body.primeGpu === true, signal);
    warming?.abort();
    // Held from the load through the last chunk (`engineQueue.ts`): a turn arriving
    // while another loads or streams waits for it — never aborting the running answer.
    const release = await queue.acquire(signal);
    try {
      // The SAME fit the probe reported decides where the model fits; where it fits on both
      // backends the adaptive controller's plan picks (`bfiBackendAdvisor.ts`). The device and the
      // refusals are read holding the queue, so a waiting turn sees a GPU the one before it lost.
      const device = await servable();
      const { fit, observe } = await advisor.place(row, device, body, async (backend) =>
        predictedContext((await bfi()).BfiEngine, row, device, backend),
      );
      if (!fit.fits) {
        // The device's own reason says what to do ("restart the editor"); a GPU that never opened has none.
        const why = gpuStuck ? gpuLost : (device.backends?.webgpu?.reason ?? device.reason ?? gpuLost);
        throw unfitError(fit.reason, gpuLost !== undefined && !device.supported ? why : undefined, refusals.messageOf(row.ref));
      }

      const live = await residentEngine(row, fit.backend, device).catch(async (e: unknown) => {
        if (!cpuRetryIsOurs(e, fit.backend, device)) throw toEngineError(e);

        const refused = toEngineError(gpuLoadError(e));
        refusals.add(row.ref, gpuFailureCode(e), refused.message);
        dropGpuEngine();
        const cpu = restrictBackends(device, ['cpu']);
        if (!localModelFit(row, cpu).fits) {
          refusals.noCpuFor(row.ref);
          throw refused;
        }

        reportCpuMove(gpuFailureCode(e), errorMessage(e));
        return residentEngine(row, 'cpu', cpu).catch((retry: unknown) => {
          const failed = toEngineError(retry);
          refusals.noCpuFor(row.ref, codedMessage(failed));
          throw failed;
        });
      });
      const chunks = bfiChunks(live, JSON.stringify({ ...body, stream: true }), signal, mapError, crashes);
      // A turn that ended up on the CPU says nothing about the backend the advisor chose.
      const stream = resident?.backend === fit.backend ? observe(chunks) : chunks;
      options.onServing?.(resident?.backend);
      return releasing(stream, () => {
        release();
        options.onServing?.(undefined);
      });
    } catch (e) {
      release();
      throw e;
    }
  }

  return { runtime: 'bfi', baseUrl: BFI_ENGINE_BASE_URL, ...prober, support, chatCompletions };
}
