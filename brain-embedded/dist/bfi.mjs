import {
  BFI_ENGINE_BASE_URL,
  BFI_UNSUPPORTED,
  anyBfiModelDownloaded,
  bfiSupportWithoutWasm,
  bfiWorkerFrame,
  bytesPerParam,
  catalogProbe,
  cpuMemoryCeiling,
  createAdaptiveController,
  createControllerTuning,
  createHfModelStore,
  createPushStream,
  encodeCompatibilityKey,
  formatLocalModelRef,
  hfResolveUrl,
  isWasmTrap,
  kvBytesPerToken,
  localCatalogFor,
  localCatalogModel,
  localModelFit,
  now,
  planQuantization,
  restrictBackends,
  serveEngineWorker,
  servePageEngines,
  webGpuSupport
} from "./chunk-NQ5IODBS.mjs";
import {
  PageEngineError,
  abortReason,
  errorMessage,
  memoizedProbe,
  reportPageEngineDecision,
  reportPageEngineFailure
} from "./chunk-P5XMMFIK.mjs";

// src/pageEngines/bfiLoader.ts
import { probeHardwareConcurrency, withTimeout } from "@seanhogg/builderforce-memory-engine/device";

// src/pageEngines/bfiBackendAdvisor.ts
var unobserved = (fit) => ({ fit, observe: (chunks) => chunks });
var modelOf = (row) => ({ id: row.model, paramsB: row.params / 1e9, quantization: "q4" });
var maxTokensOf = (body) => {
  const n = body.max_tokens ?? body.max_completion_tokens;
  return typeof n === "number" && n > 0 ? n : void 0;
};
function createBfiBackendAdvisor(options = {}) {
  const controller = createAdaptiveController(void 0, options.controller);
  const tuning = createControllerTuning(controller, {
    ...options.learner ? { learner: options.learner } : {},
    onApplied: (recommendation) => reportPageEngineDecision("bfi", "tuning", [recommendation.reason, `now ${recommendation.strategy}`])
  });
  return {
    async place(row, servable, body, contextFor) {
      const fit = localModelFit(row, servable);
      if (!fit.fits) return unobserved(fit);
      const onGpu = localModelFit(row, restrictBackends(servable, ["webgpu"]));
      const onCpu = localModelFit(row, restrictBackends(servable, ["cpu"]));
      if (!onGpu.fits || !onCpu.fits) return unobserved(fit);
      const ramBytes = servable.backends?.cpu?.deviceMemoryBytes;
      const maxTokens = maxTokensOf(body);
      const decided = controller.decide(modelOf(row), {
        prompt: JSON.stringify(body.messages ?? ""),
        ...maxTokens !== void 0 ? { maxTokens } : {},
        hardware: { webgpu: true, ...ramBytes ? { ramBytes } : {} }
      });
      const { plan: planned, workload } = decided.decision;
      const reasoning = [...planned.reasoning];
      let backend = planned.backend;
      if (backend !== fit.backend) {
        const needed = workload.promptTokens + workload.decodeTokens;
        const window = await contextFor(backend);
        if (needed > window) {
          reasoning.push(`kept ${fit.backend}: the ${backend} window (${window} tokens) cannot hold ~${needed}`);
          backend = fit.backend;
        }
      }
      const ran = { ...decided, decision: { ...decided.decision, plan: { ...planned, backend, strategy: backend === "cpu" ? "cpu-only" : "gpu-only", reasoning } } };
      reportPageEngineDecision("bfi", "backend", [`${row.model} on ${backend}`, ...reasoning]);
      async function* observe(chunks) {
        const start = now();
        let tokens = 0;
        for await (const chunk of chunks) {
          if (chunk.choices[0]?.delta.content) tokens += 1;
          yield chunk;
        }
        try {
          tuning.record(controller.complete(ran, { measuredCostMs: now() - start, tokens }));
        } catch (e) {
          reportPageEngineFailure("bfi", "tuning", e);
        }
      }
      return { fit: { fits: true, backend }, observe };
    }
  };
}

// src/pageEngines/bfiChunks.ts
var REUSED_PREFIX_USAGE_KEY = "reused_prefix_tokens";
function closingChunk(finalJson) {
  try {
    const final = JSON.parse(finalJson);
    const finish = final.choices?.[0]?.finish_reason ?? null;
    const reused = typeof final.reusedPrefixTokens === "number" ? { [REUSED_PREFIX_USAGE_KEY]: final.reusedPrefixTokens } : {};
    const usage = final.usage || Object.keys(reused).length > 0 ? { ...final.usage, ...reused } : void 0;
    if (!finish && !usage) return null;
    return {
      ...final.model ? { model: final.model } : {},
      choices: [{ index: 0, delta: {}, finish_reason: finish }],
      ...usage ? { usage } : {}
    };
  } catch {
    return null;
  }
}
async function* bfiChunks(engine, requestJson, signal, mapError, crashes) {
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  const stream = createPushStream();
  const onCrash = (error) => stream.fail(signal?.aborted ? abortReason(signal) : mapError(error));
  crashes.add(onCrash);
  engine.chat(
    requestJson,
    (json) => {
      try {
        stream.push(JSON.parse(json));
      } catch (e) {
        reportPageEngineFailure("bfi", "chunk", e);
      }
    },
    controller.signal
  ).then(
    (final) => {
      const closing = closingChunk(final);
      if (closing) stream.push(closing);
      stream.end();
    },
    (error) => stream.fail(signal?.aborted ? abortReason(signal) : mapError(error))
  );
  try {
    yield* stream.iterate(() => controller.abort());
  } finally {
    crashes.delete(onCrash);
    signal?.removeEventListener("abort", onAbort);
  }
}

// src/pageEngines/bfiKvPlan.ts
var BFI_PREFIX_BUDGET_OPTION = "prefixCacheBudgetBytes";
var BFI_KV_DTYPE_OPTION = "kvDtype";
var BFI_PREFIX_CACHE_TOKENS = 16384;
function kvElementBytes(backend, support) {
  if (backend !== "webgpu" || !support.f16) return 4;
  return planQuantization({ native: "fp16", backend: "bfi", preconvert: false }).bytesPerParam;
}
var kvDtypeOf = (backend, support) => bytesPerParam("fp16") === kvElementBytes(backend, support) ? "f16" : "f32";
function kvCompatibilityOf(row, backend, support) {
  const kv = row.kv;
  return encodeCompatibilityKey({
    modelId: row.model,
    weightsHash: `${row.ref}:${row.bytes}`,
    tokenizerId: row.family,
    positionalConfig: `ctx=${row.contextTokens}`,
    attentionConfig: `${kv ? `layers=${kv.layers}:kvHeads=${kv.kvHeads}:headDim=${kv.headDim}` : "shape=unknown"}:${backend}:kv=${kvDtypeOf(backend, support)}`
  });
}
function planBfiLoad(row, backend, support) {
  if (!row.kv) return {};
  const perToken = kvBytesPerToken(row.kv.layers, row.kv.kvHeads * row.kv.headDim, kvElementBytes(backend, support));
  const tokens = Math.min(row.contextTokens, BFI_PREFIX_CACHE_TOKENS);
  return perToken > 0 && tokens > 0 ? { [BFI_PREFIX_BUDGET_OPTION]: Math.round(perToken * tokens), [BFI_KV_DTYPE_OPTION]: kvDtypeOf(backend, support) } : {};
}

// src/pageEngines/bfiContext.ts
var BFI_CONTEXT_FLOOR = 2048;
function predictedContext(engine, row, support, backend) {
  const cpuBudget = support.backends?.cpu?.kvBudgetBytes;
  const planned = !row.kv ? 0 : backend === "cpu" ? engine.contextFor({
    ...row.kv,
    trainedContext: row.contextTokens,
    backend: "cpu",
    ...cpuBudget ? { kvBudgetBytes: cpuBudget } : {}
  }) : engine.contextFor({
    ...row.kv,
    trainedContext: row.contextTokens,
    f16: support.f16,
    maxStorageBufferBindingSizeBytes: support.maxStorageBufferBindingSizeBytes ?? support.maxBufferBytes
  });
  return planned > 0 ? planned : Math.min(BFI_CONTEXT_FLOOR, row.contextTokens);
}

// src/pageEngines/bfiErrors.ts
var BFI_STATUS = {
  webgpu_unavailable: 503,
  cpu_memory_exceeded: 503,
  context_exceeded: 413,
  invalid_request: 400
};
var GPU_LOAD_OOM = /^load_failed:.*(gpu allocation failed|out of memory)/i;
function isGpuLoadOutOfMemory(e) {
  return GPU_LOAD_OOM.test(errorMessage(e));
}
function bfiError(e) {
  if (e instanceof PageEngineError) return e;
  const message = errorMessage(e);
  const code = /^([a-z_]+):/.exec(message)?.[1];
  return code && BFI_STATUS[code] ? new PageEngineError(BFI_STATUS[code], code, message) : e;
}
var crashError = (e) => new PageEngineError(503, "bfi_engine_crashed", `bfi_engine_crashed: ${errorMessage(e)}`);

// src/pageEngines/bfiStreams.ts
function cancellable(source) {
  const reader = source.getReader();
  let finished = false;
  const stream = new ReadableStream({
    async pull(controller) {
      const next = await reader.read();
      if (next.done) {
        finished = true;
        controller.close();
      } else controller.enqueue(next.value);
    },
    cancel(reason) {
      finished = true;
      return reader.cancel(reason);
    }
  });
  return {
    stream,
    cancel() {
      if (finished) return;
      finished = true;
      void reader.cancel().catch((e) => reportPageEngineFailure("bfi", "cancel", e));
    }
  };
}
async function* releasing(chunks, release) {
  try {
    yield* chunks;
  } finally {
    release();
  }
}

// src/pageEngines/engineQueue.ts
function createEngineQueue() {
  let tail = Promise.resolve();
  return {
    acquire(signal) {
      let release;
      const held = new Promise((resolve) => release = resolve);
      const previous = tail;
      tail = previous.then(() => held);
      let released = false;
      const once = () => {
        if (released) return;
        released = true;
        release();
      };
      return new Promise((resolve, reject) => {
        const onAbort = () => {
          reject(abortReason(signal));
          void previous.then(once);
        };
        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener("abort", onAbort, { once: true });
        void previous.then(() => {
          if (signal?.aborted) return;
          signal?.removeEventListener("abort", onAbort);
          resolve(once);
        });
      });
    }
  };
}

// src/pageEngines/bfiEngine.ts
function createBfiEngine(options) {
  const backends = options.backends ?? ["webgpu", "cpu"];
  const advisor = options.advisor ?? createBfiBackendAdvisor();
  let module;
  let poisoned = false;
  const crashes = /* @__PURE__ */ new Set();
  const bfi = () => {
    if (!module) {
      poisoned = false;
      const loading = options.loadBfi();
      module = loading;
      loading.catch(() => {
        if (module === loading) module = void 0;
      });
    }
    return module;
  };
  const engines = /* @__PURE__ */ new Map();
  let resident;
  const queue = createEngineQueue();
  const served = /* @__PURE__ */ new Map();
  const gpuRefused = /* @__PURE__ */ new Set();
  const trapped = (error) => {
    if (!isWasmTrap(error)) return false;
    if (poisoned) return true;
    poisoned = true;
    module = void 0;
    for (const engine of engines.values()) {
      try {
        engine.dispose?.();
      } catch (e) {
        reportPageEngineFailure("bfi", "unload", e);
      }
    }
    engines.clear();
    resident = void 0;
    prober.invalidate();
    reportPageEngineFailure("bfi", "trap", error);
    const failure = crashError(error);
    for (const end of [...crashes]) end(failure);
    options.onTrap?.(error);
    return true;
  };
  const dropGpuEngine = () => {
    const gpu = engines.get("webgpu");
    engines.delete("webgpu");
    if (resident?.backend === "webgpu") resident = void 0;
    try {
      if (gpu?.dispose) gpu.dispose();
      else gpu?.unload();
    } catch (e) {
      reportPageEngineFailure("bfi", "unload", e);
    }
    prober.invalidate();
  };
  const mapError = (e) => {
    if (trapped(e)) return crashError(e);
    if (errorMessage(e).startsWith("webgpu_unavailable")) dropGpuEngine();
    return bfiError(e);
  };
  const toEngineError = (e) => {
    const mapped = mapError(e);
    return mapped instanceof PageEngineError ? mapped : new PageEngineError(503, "bfi_engine_unavailable", errorMessage(e));
  };
  const withDeviceMemory = (s) => {
    const cpu = s.backends?.cpu;
    if (!cpu || cpu.deviceMemoryBytes !== void 0) return s;
    const deviceMemoryBytes = options.deviceMemoryBytes;
    return {
      ...s,
      backends: {
        ...s.backends,
        cpu: {
          ...cpu,
          ...deviceMemoryBytes !== void 0 ? { deviceMemoryBytes } : {},
          maxMemoryBytes: cpuMemoryCeiling(deviceMemoryBytes)
        }
      }
    };
  };
  const support = async () => {
    try {
      return options.supportFromEngine || await anyBfiModelDownloaded(options.store) ? withDeviceMemory(await (await bfi()).BfiEngine.support()) : await bfiSupportWithoutWasm(options.deviceMemoryBytes);
    } catch (e) {
      reportPageEngineFailure("bfi", "support", e);
      return BFI_UNSUPPORTED;
    }
  };
  const servable = async () => restrictBackends(await support(), backends);
  const residentEngine = async (row, backend, device) => {
    const current = engines.get(backend);
    const compat = kvCompatibilityOf(row, backend, device).key;
    if (current && resident?.ref === row.ref && resident.backend === backend && resident.compat === compat) return current;
    if (resident) {
      const previous = engines.get(resident.backend);
      resident = void 0;
      try {
        previous?.unload();
      } catch (e) {
        reportPageEngineFailure("bfi", "unload", e);
      }
    }
    let engine = engines.get(backend);
    if (!engine) {
      engine = await (await bfi()).BfiEngine.create({ backend });
      engines.set(backend, engine);
    }
    const { stream, bytes } = await options.store.open(row.ref);
    const source = cancellable(stream);
    let info;
    try {
      const loadOptions = planBfiLoad(row, backend, device);
      info = await engine.load(source.stream, bytes, void 0, Object.keys(loadOptions).length > 0 ? loadOptions : void 0);
    } finally {
      source.cancel();
    }
    resident = { ref: row.ref, backend, compat };
    if (info.contextTokens > 0 && served.get(row.ref) !== info.contextTokens) {
      served.set(row.ref, info.contextTokens);
      prober.invalidate();
    }
    return engine;
  };
  const prober = memoizedProbe("bfi", async () => {
    const rows = localCatalogFor("bfi");
    const states = await Promise.all(rows.map((row) => options.store.status(row.ref)));
    const ready = new Set(rows.filter((_, i) => states[i] === "ready").map((row) => row.ref));
    if (ready.size === 0) return null;
    const device = await servable();
    const { BfiEngine } = await bfi();
    return catalogProbe(
      "bfi",
      BFI_ENGINE_BASE_URL,
      device,
      async (row) => ready.has(row.ref),
      (row, backend) => served.get(row.ref) ?? predictedContext(BfiEngine, row, device, backend)
    );
  }, options);
  async function chatCompletions(body, signal) {
    const row = localCatalogModel(formatLocalModelRef("bfi", typeof body.model === "string" ? body.model : ""));
    if (!row) throw new PageEngineError(404, "model_not_found");
    if (await options.store.status(row.ref) !== "ready") throw new PageEngineError(503, "model_not_downloaded");
    if (signal?.aborted) throw abortReason(signal);
    const all = await servable();
    const release = await queue.acquire(signal);
    try {
      const device = gpuRefused.has(row.ref) ? restrictBackends(all, ["cpu"]) : all;
      const { fit, observe } = await advisor.place(
        row,
        device,
        body,
        async (backend) => predictedContext((await bfi()).BfiEngine, row, device, backend)
      );
      if (!fit.fits) throw new PageEngineError(503, "model_unfit", fit.reason);
      let usedCpuFallback = false;
      const live = await residentEngine(row, fit.backend, device).catch(async (e) => {
        if (fit.backend !== "webgpu" || !isGpuLoadOutOfMemory(e)) throw toEngineError(e);
        gpuRefused.add(row.ref);
        dropGpuEngine();
        const cpu = restrictBackends(device, ["cpu"]);
        if (!localModelFit(row, cpu).fits) throw toEngineError(e);
        reportPageEngineFailure("bfi", "load", e);
        usedCpuFallback = true;
        return residentEngine(row, "cpu", cpu).catch((retry) => {
          throw toEngineError(retry);
        });
      });
      const chunks = bfiChunks(live, JSON.stringify({ ...body, stream: true }), signal, mapError, crashes);
      return releasing(usedCpuFallback ? chunks : observe(chunks), release);
    } catch (e) {
      release();
      throw e;
    }
  }
  return { runtime: "bfi", baseUrl: BFI_ENGINE_BASE_URL, ...prober, support, chatCompletions };
}

// src/pageEngines/bfiEmbedder.ts
var BFI_EMBED_MAX_TOKENS = 1024;
var BFI_EMBED_BATCH = 8;
function embedKvBudgetBytes(row) {
  const kv = row.kv;
  return kv ? kv.layers * kv.kvHeads * kv.headDim * 2 * 4 * (BFI_EMBED_MAX_TOKENS + 1) : void 0;
}
function parseEmbeddings(json, expected) {
  const parsed = JSON.parse(json);
  const recipe = parsed.bfi;
  if (!Array.isArray(parsed.data) || parsed.data.length !== expected || !recipe || !(recipe.dimensions > 0)) {
    throw new Error(`bfi embed: expected ${expected} vectors with a stated width`);
  }
  for (const row of parsed.data) {
    if (!Array.isArray(row.embedding) || row.embedding.length !== recipe.dimensions) {
      throw new Error(`bfi embed: a vector is not ${recipe.dimensions} wide`);
    }
  }
  return parsed;
}
function createBfiEmbedder(options) {
  const batch = Math.max(1, options.batch ?? BFI_EMBED_BATCH);
  const queue = createEngineQueue();
  let engine;
  const row = () => {
    const found = localCatalogModel(formatLocalModelRef("bfi", options.model));
    if (!found) throw new Error(`bfi embed: "${options.model}" is not in the local model catalog`);
    return found;
  };
  const drop = () => {
    const dying = engine;
    engine = void 0;
    void dying?.then((e) => {
      try {
        e.dispose?.();
      } catch (err) {
        reportPageEngineFailure("bfi", "unload", err);
      }
    }, () => void 0);
  };
  const ensure = () => {
    engine ??= (async () => {
      const model = row();
      if (await options.store.status(model.ref) !== "ready") throw new Error("bfi embed: the embedding model is not downloaded");
      const made = await (await options.loadBfi()).BfiEngine.create({ backend: "cpu" });
      if (typeof made.embed !== "function") {
        made.dispose?.();
        throw new Error("bfi_embed_unsupported: this bfi build predates the embed call; rebuild and re-vendor the addon");
      }
      const { stream, bytes } = await options.store.open(model.ref);
      const source = cancellable(stream);
      try {
        const kvBudgetBytes = embedKvBudgetBytes(model);
        await made.load(source.stream, bytes, void 0, { prefixCacheBudgetBytes: 0, ...kvBudgetBytes ? { kvBudgetBytes } : {} });
      } catch (e) {
        made.dispose?.();
        throw e;
      } finally {
        source.cancel();
      }
      return made;
    })();
    const started = engine;
    started.catch(() => {
      if (engine === started) engine = void 0;
    });
    return engine;
  };
  return {
    async downloaded() {
      return await options.store.status(row().ref) === "ready";
    },
    async embed(texts, signal) {
      const release = await queue.acquire(signal);
      try {
        const live = await ensure();
        const vectors = [];
        let recipe;
        for (let start = 0; start < texts.length; start += batch) {
          const slice = texts.slice(start, start + batch);
          const parsed = parseEmbeddings(await live.embed(JSON.stringify({ input: slice }), signal), slice.length);
          if (recipe && recipe.dimensions !== parsed.bfi.dimensions) throw new Error("bfi embed: the width changed between batches");
          recipe = parsed.bfi;
          for (const item of [...parsed.data].sort((a, b) => a.index - b.index)) vectors.push(Float32Array.from(item.embedding));
        }
        if (!recipe) throw new Error("bfi embed: nothing to embed");
        return { vectors, dimensions: recipe.dimensions, pooling: recipe.pooling, normalised: recipe.normalised, revision: recipe.revision };
      } catch (e) {
        if (isWasmTrap(e) || errorMessage(e).startsWith("webgpu_unavailable")) drop();
        throw e;
      } finally {
        release();
      }
    },
    dispose: drop
  };
}

// src/pageEngines/bfiWorker.ts
function relayedStore(post) {
  let seq = 0;
  const waiting = /* @__PURE__ */ new Map();
  const ask = (op, args) => new Promise((resolve, reject) => {
    const id = `q${++seq}`;
    waiting.set(id, { resolve, reject });
    post({ type: "bfi.store", id, op, ...args });
  });
  return {
    store: {
      status: (ref) => ask("status", { ref }),
      async open(ref) {
        const { handle, bytes } = await ask("open", { ref });
        const stream = new ReadableStream({
          async pull(controller) {
            const chunk = await ask("read", { handle });
            if (!chunk || chunk.byteLength === 0) controller.close();
            else controller.enqueue(chunk);
          },
          cancel() {
            post({ type: "bfi.store", id: "", op: "close", handle });
          }
        });
        return { stream, bytes };
      }
    },
    answer(frame) {
      const w = waiting.get(frame.id);
      if (!w) return;
      waiting.delete(frame.id);
      if (frame.ok) w.resolve(frame.result);
      else w.reject(new Error(frame.error ?? "store_failed"));
    }
  };
}
function runBfiWorker(scope = globalThis, options = {}) {
  const post = (message) => scope.postMessage(message);
  const relay = relayedStore(post);
  let engine;
  let init;
  const load = async () => {
    const { wasmUrl, threads } = init;
    try {
      if (options.loadBfi) return await (threads ? options.loadBfi(wasmUrl, threads) : options.loadBfi(wasmUrl));
      return await loadBfiWeb(wasmUrl, void 0, threads ? { threads } : {});
    } catch (e) {
      if (isBfiThreadsError(e)) post({ type: "bfi.threadsFailed", message: errorMessage(e) });
      throw e;
    }
  };
  const served = serveEngineWorker(
    {
      post,
      listen: (onMessage) => {
        const listener = (event) => onMessage(event.data);
        scope.addEventListener("message", listener);
        return () => scope.removeEventListener("message", listener);
      },
      onUncaught(listener) {
        const realm = scope;
        realm.addEventListener?.("error", (event) => {
          if (listener(event.error)) event.preventDefault?.();
        });
        realm.addEventListener?.("unhandledrejection", (event) => {
          if (listener(event.reason)) event.preventDefault?.();
        });
      }
    },
    () => engine ? [engine] : [],
    (message) => {
      const f = bfiWorkerFrame(message);
      if (f?.type === "bfi.init") {
        if (engine) return;
        init = f;
        engine = createBfiEngine({
          loadBfi: load,
          store: f.relayStore ? relay.store : options.store ?? createHfModelStore(),
          ...f.backends ? { backends: f.backends } : {},
          onTrap: (error) => served.fatal(error)
        });
      } else if (f?.type === "bfi.support") {
        const answer = engine ? engine.support() : Promise.reject(new Error("bfi.init has not arrived"));
        void answer.then(
          (support) => post({ type: "bfi.supported", id: f.id, support }),
          () => post({ type: "bfi.supported", id: f.id })
        );
      } else if (f?.type === "bfi.stored") relay.answer(f);
    },
    { onFatal: forgetBfiWeb }
  );
}

// src/pageEngines/bfiLoader.ts
var BFI_THREADS_START_TIMEOUT_MS = 1e4;
var BfiThreadsError = class extends Error {
  constructor(message) {
    super(`bfi_threads_failed: ${message}`);
    this.name = "BfiThreadsError";
  }
};
var isBfiThreadsError = (e) => e instanceof Error && e.name === "BfiThreadsError";
function canUseBfiThreads(scope = globalThis) {
  const g = scope;
  return g.crossOriginIsolated === true && typeof g.SharedArrayBuffer === "function" && typeof g.Worker === "function";
}
async function hasWebGpuAdapter() {
  return (await webGpuSupport()).supported;
}
var importByUrl = (moduleUrl) => import(
  /* webpackIgnore: true */
  /* @vite-ignore */
  moduleUrl
);
var importBfiWeb = () => import("@seanhogg/bfi-web");
var loaded;
var loadedFrom;
function loadBfiWeb(wasmUrl, importer = importBfiWeb, options = {}) {
  const url = typeof wasmUrl === "string" || wasmUrl instanceof URL ? String(wasmUrl) : "wasm bytes";
  if (loaded) {
    if (loadedFrom !== url) console.warn(`bfi-web already initialized from ${loadedFrom}; ignoring ${url}`);
    return loaded;
  }
  loadedFrom = url;
  const attempt = (async () => {
    const threaded = await loadThreaded(options);
    if (threaded) return threaded;
    const module = await importer();
    await module.default({ module_or_path: wasmUrl });
    return { BfiEngine: module.BfiEngine };
  })();
  loaded = attempt;
  attempt.catch(() => {
    if (loaded === attempt) {
      loaded = void 0;
      loadedFrom = void 0;
    }
  });
  return attempt;
}
async function loadThreaded(options) {
  const { threads } = options;
  if (!threads || !canUseBfiThreads() || await hasWebGpuAdapter()) return null;
  try {
    const module = await (options.importThreads ?? importByUrl)(threads.moduleUrl);
    await module.default({ module_or_path: threads.wasmUrl });
    const pool = module.initThreads?.(Math.max(1, options.threadCount ?? probeHardwareConcurrency() ?? 1));
    if (pool) await withTimeout(pool, options.threadsTimeoutMs ?? BFI_THREADS_START_TIMEOUT_MS, "initThreads");
    return { BfiEngine: module.BfiEngine };
  } catch (e) {
    throw new BfiThreadsError(e instanceof Error ? e.message : String(e));
  }
}
function forgetBfiWeb() {
  loaded = void 0;
  loadedFrom = void 0;
}
export {
  BFI_THREADS_START_TIMEOUT_MS,
  BfiThreadsError,
  bfiSupportWithoutWasm,
  createBfiEmbedder,
  createBfiEngine,
  forgetBfiWeb,
  hfResolveUrl,
  isBfiThreadsError,
  isWasmTrap,
  loadBfiWeb,
  runBfiWorker,
  serveEngineWorker,
  servePageEngines
};
//# sourceMappingURL=bfi.mjs.map