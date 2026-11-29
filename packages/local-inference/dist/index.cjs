"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  BFI_CPU_LIMITS: () => BFI_CPU_LIMITS,
  BFI_DISCOVERY_ENV: () => BFI_DISCOVERY_ENV,
  BFI_DISCOVERY_RELATIVE_PATH: () => BFI_DISCOVERY_RELATIVE_PATH,
  BFI_ENGINE_BASE_URL: () => BFI_ENGINE_BASE_URL,
  BROWSER_ENGINE_BASE_URL: () => BROWSER_ENGINE_BASE_URL,
  DEFAULT_PROBE_TIMEOUT_MS: () => DEFAULT_PROBE_TIMEOUT_MS,
  ENGINE_BY_FORMAT: () => ENGINE_BY_FORMAT,
  GATEWAY_ATTEMPT_TARGET: () => GATEWAY_ATTEMPT_TARGET,
  GATEWAY_COMPLETIONS_PATH: () => GATEWAY_COMPLETIONS_PATH,
  HOST_FALLBACK_RUNTIMES: () => HOST_FALLBACK_RUNTIMES,
  HTTP_LOCAL_RUNTIMES: () => HTTP_LOCAL_RUNTIMES,
  LEGACY_RUNTIME_IDS: () => LEGACY_RUNTIME_IDS,
  LOCAL_COMPLETIONS_PATH: () => LOCAL_COMPLETIONS_PATH,
  LOCAL_MODEL_CACHE: () => LOCAL_MODEL_CACHE,
  LOCAL_MODEL_CATALOG: () => LOCAL_MODEL_CATALOG,
  LOCAL_MODEL_PREFIX: () => LOCAL_MODEL_PREFIX,
  LOCAL_MODEL_USES: () => LOCAL_MODEL_USES,
  LOCAL_PICKER_GROUPS: () => LOCAL_PICKER_GROUPS,
  LOCAL_RUNTIMES: () => LOCAL_RUNTIMES,
  LOCAL_RUNTIME_IDS: () => LOCAL_RUNTIME_IDS,
  LOGPROB_ENGINE_ORDER: () => LOGPROB_ENGINE_ORDER,
  LocalFirstUnavailableError: () => LocalFirstUnavailableError,
  OLLAMA_EMBED_TIMEOUT_MS: () => OLLAMA_EMBED_TIMEOUT_MS,
  ONNX_BONSAI_CATALOG: () => ONNX_BONSAI_CATALOG,
  ON_DEVICE_RUNTIME_IDS: () => ON_DEVICE_RUNTIME_IDS,
  SERVER_STAMPED_RUNTIME_IDS: () => SERVER_STAMPED_RUNTIME_IDS,
  VRAM_PER_MAX_BUFFER: () => VRAM_PER_MAX_BUFFER,
  WEBLLM_ENGINE_BASE_URL: () => WEBLLM_ENGINE_BASE_URL,
  assumedDeviceMemoryBytes: () => assumedDeviceMemoryBytes,
  bytesPerParam: () => bytesPerParam,
  canonicalLocalModelRef: () => canonicalLocalModelRef,
  clientPinOf: () => clientPinOf,
  cpuMemoryCeiling: () => cpuMemoryCeiling,
  createCacheStorageModelStore: () => createCacheStorageModelStore,
  createHfModelStore: () => createHfModelStore,
  createIdbModelStore: () => createIdbModelStore,
  createLocalModelStore: () => createLocalModelStore,
  createLocalRuntimeProber: () => createLocalRuntimeProber,
  createLogprobPort: () => createLogprobPort,
  createMemoryModelStore: () => createMemoryModelStore,
  createPushStream: () => createPushStream,
  deferredLocalModelStore: () => deferredLocalModelStore,
  deviceMemoryFit: () => deviceMemoryFit,
  downloadModel: () => downloadModel,
  estimateWeightBytes: () => estimateWeightBytes,
  fetchLocal: () => fetchLocal,
  formatLocalModelRef: () => formatLocalModelRef,
  hfResolveUrl: () => hfResolveUrl,
  hostedCatalogId: () => hostedCatalogId,
  hostedDirectRef: () => hostedDirectRef,
  httpLogprobEngine: () => httpLogprobEngine,
  idbDone: () => done,
  idbRequest: () => request,
  isLocalChatModel: () => isLocalChatModel,
  isLocalModelRef: () => isLocalModelRef,
  isLocalRuntimeId: () => isLocalRuntimeId,
  isOnDeviceRuntimeId: () => isOnDeviceRuntimeId,
  isServableLocalModel: () => isServableLocalModel,
  isServerStampedRuntimeId: () => isServerStampedRuntimeId,
  labelLogprobsRequest: () => labelLogprobsRequest,
  lazyIdbStore: () => lazyIdbStore,
  localAuthHeaders: () => localAuthHeaders,
  localCatalogFor: () => localCatalogFor,
  localCatalogModel: () => localCatalogModel,
  localCatalogView: () => localCatalogView,
  localChatCompletionsUrl: () => localChatCompletionsUrl,
  localEngineFor: () => localEngineFor,
  localFirstPlan: () => localFirstPlan,
  localModelFit: () => localModelFit,
  localModelLabel: () => localModelLabel,
  localModelUnfitReason: () => localModelUnfitReason,
  localModelsUrl: () => localModelsUrl,
  localPickerGroup: () => localPickerGroup,
  localPickerView: () => localPickerView,
  localRuntime: () => localRuntime,
  matchLocalChatEndpoint: () => matchLocalChatEndpoint,
  normalizeLocalBaseUrl: () => normalizeLocalBaseUrl,
  normalizeLocalRuntimeId: () => normalizeLocalRuntimeId,
  ollamaEmbed: () => ollamaEmbed,
  ollamaEmbedFingerprint: () => ollamaEmbedFingerprint,
  ollamaEmbedder: () => ollamaEmbedder,
  ollamaEmbedderSource: () => ollamaEmbedderSource,
  ollamaLoadedModels: () => ollamaLoadedModels,
  ollamaResidentEmbedModel: () => ollamaResidentEmbedModel,
  ollamaResidentModel: () => ollamaResidentModel,
  openIdbStore: () => openIdbStore,
  parseBfiDiscovery: () => parseBfiDiscovery,
  parseLocalModelRef: () => parseLocalModelRef,
  pricedId: () => pricedId,
  probeLocalRuntimes: () => probeLocalRuntimes,
  readLabelLogprobs: () => readLabelLogprobs,
  residentModelTracker: () => residentModelTracker,
  rewriteToLocalUrl: () => rewriteToLocalUrl,
  runLocalFirst: () => runLocalFirst,
  runsOnDevice: () => runsOnDevice,
  servedIdentity: () => servedIdentity,
  servedOnDevice: () => servedOnDevice,
  servedRef: () => servedRef
});
module.exports = __toCommonJS(src_exports);

// src/runtimes.ts
var BROWSER_ENGINE_BASE_URL = "http://browser.local";
var BFI_ENGINE_BASE_URL = "http://bfi.local";
var WEBLLM_ENGINE_BASE_URL = "http://webllm.local";
var KIMI_CODE_CATALOG_ALIASES = {
  "k2": "moonshotai/kimi-k2",
  "kimi-k2": "moonshotai/kimi-k2",
  "kimi-k2-0905": "moonshotai/kimi-k2-0905",
  "kimi-k2-thinking": "moonshotai/kimi-k2-thinking",
  "k2.5": "moonshotai/kimi-k2.5",
  "kimi-k2.5": "moonshotai/kimi-k2.5",
  "k2.6": "moonshotai/kimi-k2.6",
  "kimi-k2.6": "moonshotai/kimi-k2.6",
  "kimi-k2.7-code": "moonshotai/kimi-k2.7-code",
  "k3": "moonshotai/kimi-k3",
  "kimi-k3": "moonshotai/kimi-k3",
  "kimi-k3.1-pro": "moonshotai/kimi-k3.1-pro",
  // The book prices Kimi's moving alias under its own `~` id; there is no plain `moonshotai/kimi-latest`.
  "kimi-latest": "~moonshotai/kimi-latest"
};
var RUNTIME_DATA = [
  { id: "bfi-serve", automaticRank: 30, label: "Synapse", onDevice: true, catalog: "probe", tools: "all", reach: "http", ownedBy: "bfi", serverStamped: true },
  {
    id: "ollama",
    automaticRank: 50,
    label: "Ollama",
    onDevice: true,
    defaultBaseUrl: "http://127.0.0.1:11434",
    catalog: "probe",
    tools: "probe",
    reach: "http"
  },
  {
    id: "freetoken",
    automaticRank: 60,
    label: "FreeToken",
    onDevice: true,
    defaultBaseUrl: "http://127.0.0.1:1919",
    catalog: "probe",
    tools: "unknown",
    reach: "http"
  },
  {
    id: "bfi",
    automaticRank: 20,
    label: "Builderforce engine",
    onDevice: true,
    defaultBaseUrl: BFI_ENGINE_BASE_URL,
    catalog: "declared",
    tools: "all",
    reach: "page",
    fallbackReach: "host",
    serverStamped: true
  },
  {
    id: "webllm",
    automaticRank: 10,
    label: "WebLLM",
    onDevice: true,
    defaultBaseUrl: WEBLLM_ENGINE_BASE_URL,
    catalog: "declared",
    tools: "unknown",
    reach: "page",
    serverStamped: true
  },
  {
    id: "browser",
    automaticRank: 40,
    // PRD 42 · A1 — generic; the probe row carries the vendor's label ("Gemini Nano",
    // "Phi-4-mini"), so the picker shows "Gemini Nano (Chrome)" / "Phi-4-mini (Edge)".
    label: "Built-in model",
    labelFromProbe: true,
    onDevice: true,
    defaultBaseUrl: BROWSER_ENGINE_BASE_URL,
    catalog: "declared",
    tools: "unknown",
    reach: "page",
    serverStamped: true
  },
  { id: "kimi-code", automaticRank: Number.POSITIVE_INFINITY, label: "Kimi Code", onDevice: false, catalog: "declared", tools: "all", reach: "http", gatewayVendor: "kimi-code", catalogAliases: KIMI_CODE_CATALOG_ALIASES, providerSampling: true, accountProvider: "kimi" }
];
var LOCAL_RUNTIMES = RUNTIME_DATA;
var HTTP_LOCAL_RUNTIMES = LOCAL_RUNTIMES.filter((r) => r.reach === "http");
var LOCAL_RUNTIME_IDS = LOCAL_RUNTIMES.map((r) => r.id);
function isLocalRuntimeId(value) {
  return typeof value === "string" && LOCAL_RUNTIME_IDS.includes(value);
}
var ON_DEVICE_RUNTIME_IDS = LOCAL_RUNTIMES.filter((r) => r.onDevice).map(
  (r) => r.id
);
var SERVER_STAMPED_RUNTIME_IDS = LOCAL_RUNTIMES.filter((r) => r.serverStamped).map(
  (r) => r.id
);
function isOnDeviceRuntimeId(value) {
  return typeof value === "string" && ON_DEVICE_RUNTIME_IDS.includes(value);
}
function isServerStampedRuntimeId(value) {
  return typeof value === "string" && SERVER_STAMPED_RUNTIME_IDS.includes(value);
}
var LEGACY_RUNTIME_IDS = { synapse: "bfi-serve" };
function normalizeLocalRuntimeId(id) {
  const legacy = Object.prototype.hasOwnProperty.call(LEGACY_RUNTIME_IDS, id) ? LEGACY_RUNTIME_IDS[id] : void 0;
  if (legacy) return legacy;
  return isLocalRuntimeId(id) ? id : void 0;
}
function localRuntime(id) {
  return LOCAL_RUNTIMES.find((r) => r.id === id);
}
var HOST_FALLBACK_RUNTIMES = LOCAL_RUNTIMES.filter((r) => r.fallbackReach === "host");

// src/pushStream.ts
function createPushStream() {
  const queue = [];
  let wake;
  let finished = false;
  let failure;
  const notify = () => {
    const w = wake;
    wake = void 0;
    w?.();
  };
  return {
    push(value) {
      if (finished) return;
      queue.push(value);
      notify();
    },
    end() {
      finished = true;
      notify();
    },
    fail(error) {
      if (finished) return;
      failure = { error };
      finished = true;
      notify();
    },
    iterate(onClose) {
      return (async function* () {
        try {
          for (; ; ) {
            while (queue.length) yield queue.shift();
            if (failure) throw failure.error;
            if (finished) return;
            await new Promise((resolve) => {
              wake = resolve;
            });
          }
        } finally {
          if (!finished) {
            finished = true;
            queue.length = 0;
            onClose?.();
          }
        }
      })();
    }
  };
}

// src/modelStore/idb.ts
var blockedOpens = /* @__PURE__ */ new WeakMap();
function isBlocked(factory, name) {
  return blockedOpens.get(factory)?.has(name) ?? false;
}
function markBlocked(factory, name) {
  let names = blockedOpens.get(factory);
  if (!names) {
    names = /* @__PURE__ */ new Set();
    blockedOpens.set(factory, names);
  }
  names.add(name);
}
function clearBlocked(factory, name) {
  blockedOpens.get(factory)?.delete(name);
}
function openRaw(factory, name, version, storeName) {
  return new Promise((resolve) => {
    if (isBlocked(factory, name)) {
      resolve(void 0);
      return;
    }
    let request2;
    try {
      request2 = version === void 0 ? factory.open(name) : factory.open(name, version);
    } catch {
      resolve(void 0);
      return;
    }
    let gaveUp = false;
    request2.onupgradeneeded = () => {
      const db = request2.result;
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
    };
    request2.onsuccess = () => {
      const db = request2.result;
      if (gaveUp) {
        db.close();
        clearBlocked(factory, name);
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request2.onerror = () => {
      if (gaveUp) clearBlocked(factory, name);
      resolve(void 0);
    };
    request2.onblocked = () => {
      if (!gaveUp) markBlocked(factory, name);
      gaveUp = true;
      resolve(void 0);
    };
  });
}
function storeOf(db, storeName, onClosed) {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    db.close();
    onClosed?.();
  };
  db.onversionchange = close;
  db.onclose = close;
  return {
    run(mode, fn) {
      return new Promise((resolve, reject) => {
        let tx;
        let req;
        try {
          tx = db.transaction(storeName, mode);
        } catch (error) {
          reject(error);
          return;
        }
        const failure = () => tx.error ?? req?.error ?? new Error(`IndexedDB transaction on ${storeName} failed`);
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = () => reject(failure());
        tx.onerror = () => reject(failure());
        try {
          req = fn(tx.objectStore(storeName));
        } catch (error) {
          try {
            tx.abort();
          } catch {
          }
          reject(error);
        }
      });
    },
    close
  };
}
async function openIdbStore(factory, config, onClosed) {
  if (!factory) return void 0;
  let db = await openRaw(factory, config.dbName, config.version, config.storeName);
  if (!db) {
    db = await openRaw(factory, config.dbName, void 0, config.storeName);
    if (!db) return void 0;
  }
  if (!db.objectStoreNames.contains(config.storeName)) {
    const next = db.version + 1;
    db.close();
    db = await openRaw(factory, config.dbName, next, config.storeName);
    if (!db || !db.objectStoreNames.contains(config.storeName)) return void 0;
  }
  return storeOf(db, config.storeName, onClosed);
}
function lazyIdbStore(factory, config) {
  let opened;
  return () => {
    if (opened) return opened;
    const attempt = openIdbStore(factory, config, () => {
      if (opened === attempt) opened = void 0;
    });
    opened = attempt;
    void attempt.then((store) => {
      if (!store && opened === attempt) opened = void 0;
    });
    return attempt;
  };
}
function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// src/modelStore/streams.ts
function streamOfBytes(bytes) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    }
  });
}
async function collectBytes(stream) {
  const reader = stream.getReader();
  const parts = [];
  let total = 0;
  for (; ; ) {
    const { done: done2, value } = await reader.read();
    if (done2) break;
    parts.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out.buffer;
}

// src/modelStore/idbModelStore.ts
function isArrayBuffer(value) {
  return value instanceof ArrayBuffer || Object.prototype.toString.call(value) === "[object ArrayBuffer]";
}
function toEntry(id, value) {
  if (value === void 0 || value === null) return void 0;
  if (isArrayBuffer(value)) return { id, bytes: value, size: value.byteLength, storedAt: 0 };
  return value;
}
function createIdbModelStore(options = {}) {
  const factory = options.indexedDB ?? globalThis.indexedDB;
  const config = {
    dbName: options.dbName ?? "bfwc-inference-models",
    storeName: options.storeName ?? "models",
    version: options.dbVersion ?? 1
  };
  const raw = options.valueFormat === "raw";
  const open = lazyIdbStore(factory, config);
  const store = {
    async get(id) {
      const db = await open();
      if (!db) return void 0;
      return toEntry(id, await db.run("readonly", (s) => s.get(id)));
    },
    async put(id, entry) {
      const db = await open();
      if (!db) return;
      const value = raw ? entry.bytes : { ...entry, id, storedAt: Date.now() };
      await db.run("readwrite", (s) => s.put(value, id));
    },
    async putStream(id, body) {
      const bytes = await collectBytes(body);
      await store.put(id, { bytes, size: bytes.byteLength });
    },
    async open(id) {
      const entry = await store.get(id);
      return entry ? { stream: streamOfBytes(entry.bytes), bytes: entry.size } : void 0;
    },
    async has(id) {
      const db = await open();
      if (!db) return false;
      return await db.run("readonly", (s) => s.count(id)) > 0;
    },
    async size(id) {
      return (await store.get(id))?.size;
    },
    async delete(id) {
      await (await open())?.run("readwrite", (s) => s.delete(id));
    },
    async keys() {
      const db = await open();
      if (!db) return [];
      return (await db.run("readonly", (s) => s.getAllKeys())).map(String);
    }
  };
  return store;
}

// src/modelStore/memoryModelStore.ts
function createMemoryModelStore() {
  const map = /* @__PURE__ */ new Map();
  const store = {
    async get(id) {
      const entry = map.get(id);
      return entry ? { ...entry, bytes: entry.bytes.slice(0) } : void 0;
    },
    async put(id, entry) {
      map.set(id, { ...entry, bytes: entry.bytes.slice(0), id, storedAt: Date.now() });
    },
    async putStream(id, body) {
      const bytes = await collectBytes(body);
      await store.put(id, { bytes, size: bytes.byteLength });
    },
    async open(id) {
      const entry = await store.get(id);
      return entry ? { stream: streamOfBytes(entry.bytes), bytes: entry.size } : void 0;
    },
    async has(id) {
      return map.has(id);
    },
    async size(id) {
      return map.get(id)?.size;
    },
    async delete(id) {
      map.delete(id);
    },
    async keys() {
      return [...map.keys()];
    }
  };
  return store;
}

// src/modelStore/cacheStorageModelStore.ts
var LOCAL_MODEL_CACHE = "builderforce-local-models";
var BYTES_HEADER = "x-builderforce-model-bytes";
var STORED_AT_HEADER = "x-builderforce-model-stored-at";
var QUANTIZATION_HEADER = "x-builderforce-model-quantization";
var PARAMS_HEADER = "x-builderforce-model-params-b";
function headersFor(meta) {
  return {
    "content-type": "application/octet-stream",
    [STORED_AT_HEADER]: String(Date.now()),
    ...meta.size !== void 0 ? { [BYTES_HEADER]: String(meta.size) } : {},
    ...meta.quantization ? { [QUANTIZATION_HEADER]: meta.quantization } : {},
    ...meta.paramsB !== void 0 ? { [PARAMS_HEADER]: String(meta.paramsB) } : {}
  };
}
function createCacheStorageModelStore(options = {}) {
  const bucket = options.bucket ?? LOCAL_MODEL_CACHE;
  const storage = () => {
    const caches = options.caches ?? globalThis.caches;
    if (!caches) throw new Error("cache_storage_unavailable");
    return caches;
  };
  const entry = async (key) => {
    const caches = storage();
    if (!await caches.has(bucket)) return void 0;
    return (await caches.open(bucket)).match(key);
  };
  const sizeOf = (res) => Number(res.headers.get(BYTES_HEADER)) || void 0;
  return {
    async get(key) {
      const res = await entry(key);
      if (!res) return void 0;
      const bytes = await res.arrayBuffer();
      const quantization = res.headers.get(QUANTIZATION_HEADER);
      const paramsB = res.headers.get(PARAMS_HEADER);
      const stored = {
        id: key,
        bytes,
        size: sizeOf(res) ?? bytes.byteLength,
        storedAt: Number(res.headers.get(STORED_AT_HEADER)) || 0,
        ...quantization ? { quantization } : {},
        ...paramsB !== null ? { paramsB: Number(paramsB) } : {}
      };
      return stored;
    },
    async put(key, input) {
      const cache = await storage().open(bucket);
      await cache.put(key, new Response(input.bytes.slice(0), { headers: headersFor(input) }));
    },
    async putStream(key, body, meta = {}) {
      const cache = await storage().open(bucket);
      await cache.put(key, new Response(body, { headers: headersFor(meta) }));
    },
    async open(key) {
      const res = await entry(key);
      if (!res?.body) return void 0;
      return { stream: res.body, bytes: sizeOf(res) ?? 0 };
    },
    async has(key) {
      return await entry(key) !== void 0;
    },
    async size(key) {
      const res = await entry(key);
      return res ? sizeOf(res) : void 0;
    },
    async delete(key) {
      const caches = storage();
      if (!await caches.has(bucket)) return;
      await (await caches.open(bucket)).delete(key);
    },
    async keys() {
      const caches = storage();
      if (!await caches.has(bucket)) return [];
      return (await (await caches.open(bucket)).keys()).map((request2) => request2.url);
    }
  };
}

// src/modelStore/download.ts
async function requestPersistentStorage(onFailure) {
  await globalThis.navigator?.storage?.persist?.().catch((e) => onFailure?.("persist", e));
}
async function downloadModel(store, key, source, options = {}) {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  await requestPersistentStorage(options.onFailure);
  const res = await fetchImpl(source.url, { credentials: "omit", ...options.signal ? { signal: options.signal } : {} });
  if (!res.ok || !res.body) throw new Error(`download_failed: HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || source.bytes;
  let loaded = 0;
  const counted = res.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        options.onProgress?.(Math.min(1, loaded / total));
        controller.enqueue(chunk);
      }
    })
  );
  await store.putStream(key, counted, { size: total });
  if (loaded !== total) {
    await store.delete(key);
    throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
  }
}

// src/ref.ts
var LOCAL_MODEL_PREFIX = "local/";
var GATEWAY_DIRECT_PREFIX = "direct/";
function formatLocalModelRef(runtime, model) {
  return `${LOCAL_MODEL_PREFIX}${runtime}/${model}`;
}
function parseLocalModelRef(ref) {
  if (!ref || !ref.startsWith(LOCAL_MODEL_PREFIX)) return null;
  const rest = ref.slice(LOCAL_MODEL_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const provider = normalizeLocalRuntimeId(rest.slice(0, slash));
  const model = rest.slice(slash + 1);
  if (!model || !provider) return null;
  return { provider, model };
}
function canonicalLocalModelRef(ref) {
  const parsed = parseLocalModelRef(ref);
  return parsed ? formatLocalModelRef(parsed.provider, parsed.model) : ref;
}
function clientPinOf(ref) {
  const local = parseLocalModelRef(ref);
  if (local || !ref || !ref.startsWith(GATEWAY_DIRECT_PREFIX)) return local;
  const rest = ref.slice(GATEWAY_DIRECT_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const vendor = rest.slice(0, slash);
  const model = rest.slice(slash + 1);
  const runtime = LOCAL_RUNTIMES.find((r) => r.gatewayVendor === vendor);
  return runtime && model ? { provider: runtime.id, model } : null;
}
function isLocalModelRef(ref) {
  return parseLocalModelRef(ref) !== null;
}
function runsOnDevice(ref) {
  const parsed = parseLocalModelRef(ref);
  return !!parsed && localRuntime(parsed.provider).onDevice;
}
var GATEWAY_ATTEMPT_TARGET = "gateway";
function servedAttempt(result) {
  return result.localFirst?.find((attempt) => attempt.outcome === "served");
}
function servedIdentity(result, requested) {
  const served = servedAttempt(result);
  if (!served) return { onDevice: runsOnDevice(result.resolvedModel), name: result.resolvedModel ?? requested };
  if (isLocalModelRef(served.target)) return { onDevice: runsOnDevice(served.target), name: served.target };
  const name = result.resolvedModel ?? (served.target !== GATEWAY_ATTEMPT_TARGET ? served.target : void 0);
  return { onDevice: false, name };
}
function servedOnDevice(result) {
  return servedIdentity(result).onDevice;
}
function servedRef(result) {
  return servedIdentity(result).name;
}
function hostedDirectRef(ref) {
  const pin = clientPinOf(ref);
  if (!pin) return void 0;
  const runtime = localRuntime(pin.provider);
  return !runtime.onDevice && runtime.gatewayVendor ? `${GATEWAY_DIRECT_PREFIX}${runtime.gatewayVendor}/${pin.model}` : void 0;
}
function hostedCatalogId(ref) {
  const pin = clientPinOf(ref);
  if (!pin) return void 0;
  const runtime = localRuntime(pin.provider);
  return runtime.onDevice ? void 0 : runtime.catalogAliases?.[pin.model];
}
function pricedId(ref) {
  return hostedCatalogId(ref) ?? hostedDirectRef(ref) ?? ref;
}

// src/webllmCatalog.generated.ts
var WEBLLM_CATALOG = [
  { modelId: "snowflake-arctic-embed-s-q0f32-MLC-b4", label: "Snowflake Arctic Embed S \xB7 B4", family: "snowflake-arctic-embed", params: 33e6, bytes: 132e6, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 250305577, f16: false, uses: ["embedding"], recommended: true },
  { modelId: "SmolLM2-135M-Instruct-q0f16-MLC", label: "SmolLM2 135M Instruct", family: "smollm2", params: 135e6, bytes: 27e7, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 377162301, f16: true, uses: ["chat"], recommended: false },
  { modelId: "SmolLM2-360M-Instruct-q4f16_1-MLC", label: "SmolLM2 360M Instruct", family: "smollm2", params: 36e7, bytes: 2025e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 394327491, f16: true, uses: ["chat"], recommended: false },
  { modelId: "snowflake-arctic-embed-m-q0f32-MLC-b4", label: "Snowflake Arctic Embed M \xB7 B4", family: "snowflake-arctic-embed", params: 109e6, bytes: 436e6, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 565601894, f16: false, uses: ["embedding"], recommended: true },
  { modelId: "TinyLlama-1.1B-Chat-v0.4-q4f16_1-MLC-1k", label: "TinyLlama 1.1B Chat v0.4 \xB7 1K", family: "tinyllama", params: 11e8, bytes: 61875e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 708040458, f16: true, uses: ["chat"], recommended: false },
  { modelId: "TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC-1k", label: "TinyLlama 1.1B Chat v1.0 \xB7 1K", family: "tinyllama", params: 11e8, bytes: 61875e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 708040458, f16: true, uses: ["chat"], recommended: false },
  { modelId: "TinyLlama-1.1B-Chat-v0.4-q4f16_1-MLC", label: "TinyLlama 1.1B Chat v0.4", family: "tinyllama", params: 11e8, bytes: 61875e4, contextTokens: 2048, tools: false, lowResource: true, vramBytes: 731109130, f16: true, uses: ["chat"], recommended: false },
  { modelId: "TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC", label: "TinyLlama 1.1B Chat v1.0", family: "tinyllama", params: 11e8, bytes: 61875e4, contextTokens: 2048, tools: false, lowResource: true, vramBytes: 731109130, f16: true, uses: ["chat"], recommended: false },
  { modelId: "gemma3-1b-it-q4f16_1-MLC", label: "Gemma3 1B IT", family: "gemma3", params: 1e9, bytes: 5625e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 745610936, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 1B Instruct", family: "llama-3.2", params: 1e9, bytes: 5625e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 921740247, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Qwen2-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2 0.5B Instruct", family: "qwen2", params: 5e8, bytes: 28125e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 990505861, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 0.5B Instruct", family: "qwen2.5", params: 5e8, bytes: 28125e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 990505861, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 Coder 0.5B Instruct", family: "qwen2.5-coder", params: 5e8, bytes: 28125e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 990505861, f16: true, uses: ["coding"], recommended: false },
  { modelId: "snowflake-arctic-embed-s-q0f32-MLC-b32", label: "Snowflake Arctic Embed S \xB7 B32", family: "snowflake-arctic-embed", params: 33e6, bytes: 132e6, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1072504504, f16: false, uses: ["embedding"], recommended: false },
  { modelId: "phi-1_5-q4f16_1-MLC", label: "Phi 1.5", family: "phi-1_5", params: 142e7, bytes: 79875e4, contextTokens: 2048, tools: false, lowResource: true, vramBytes: 1268871332, f16: true, uses: ["chat"], recommended: false },
  { modelId: "phi-1_5-q4f16_1-MLC-1k", label: "Phi 1.5 \xB7 1K", family: "phi-1_5", params: 142e7, bytes: 79875e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 1268871332, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3-0.6B-q4f16_1-MLC", label: "Qwen3 0.6B", family: "qwen3", params: 6e8, bytes: 3375e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1471508644, f16: true, uses: ["chat"], recommended: false },
  { modelId: "snowflake-arctic-embed-m-q0f32-MLC-b32", label: "Snowflake Arctic Embed M \xB7 B32", family: "snowflake-arctic-embed", params: 109e6, bytes: 436e6, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1475881206, f16: false, uses: ["embedding"], recommended: false },
  { modelId: "gemma-2b-it-q4f16_1-MLC", label: "Gemma 2B IT", family: "gemma", params: 2e9, bytes: 1125e6, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 1548243436, f16: true, bufferBytes: 262144e3, uses: ["chat"], recommended: false },
  { modelId: "gemma-2b-it-q4f16_1-MLC-1k", label: "Gemma 2B IT \xB7 1K", family: "gemma", params: 2e9, bytes: 1125e6, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 1548243436, f16: true, bufferBytes: 262144e3, uses: ["chat"], recommended: false },
  { modelId: "stablelm-2-zephyr-1_6b-q4f16_1-MLC-1k", label: "StableLM 2 Zephyr 1.6B \xB7 1K", family: "stablelm-2-zephyr", params: 16e8, bytes: 9e8, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 1585090396, f16: true, uses: ["chat"], recommended: false },
  { modelId: "gemma-2-2b-it-q4f16_1-MLC-1k", label: "Gemma 2 2B IT \xB7 1K", family: "gemma-2", params: 2e9, bytes: 1125e6, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 1660210381, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3.5-0.8B-q4f16_1-MLC", label: "Qwen3.5 0.8B", family: "qwen3.5", params: 8e8, bytes: 45e7, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1708644106, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2 1.5B Instruct", family: "qwen2", params: 15e8, bytes: 84375e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1708916736, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2-Math-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2 Math 1.5B Instruct", family: "qwen2-math", params: 15e8, bytes: 84375e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1708916736, f16: true, uses: ["math"], recommended: false },
  { modelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 1.5B Instruct", family: "qwen2.5", params: 15e8, bytes: 84375e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1708916736, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 Coder 1.5B Instruct", family: "qwen2.5-coder", params: 15e8, bytes: 84375e4, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 1708916736, f16: true, uses: ["coding"], recommended: true },
  { modelId: "Qwen2.5-Math-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 Math 1.5B Instruct", family: "qwen2.5-math", params: 15e8, bytes: 84375e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1708916736, f16: true, uses: ["math"], recommended: true },
  { modelId: "SmolLM2-1.7B-Instruct-q4f16_1-MLC", label: "SmolLM2 1.7B Instruct", family: "smollm2", params: 17e8, bytes: 95625e4, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1860373053, f16: true, uses: ["chat"], recommended: false },
  { modelId: "OLMo-2-0425-1B-Instruct-q4f16_1-MLC", label: "OLMo 2 0425 1B Instruct", family: "olmo-2-0425", params: 1e9, bytes: 5625e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1863057408, f16: true, uses: ["chat"], recommended: false },
  { modelId: "gemma-2-2b-it-q4f16_1-MLC", label: "Gemma 2 2B IT", family: "gemma-2", params: 2e9, bytes: 1125e6, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 1987366093, f16: true, uses: ["chat"], recommended: true },
  { modelId: "gemma-2-2b-jpn-it-q4f16_1-MLC", label: "Gemma 2 2B JPN IT", family: "gemma-2", params: 2e9, bytes: 1125e6, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 1987366093, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3-1.7B-q4f16_1-MLC", label: "Qwen3 1.7B", family: "qwen3", params: 17e8, bytes: 984156278, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 2135592796, f16: true, uses: ["chat"], recommended: false },
  { modelId: "RedPajama-INCITE-Chat-3B-v1-q4f16_1-MLC-1k", label: "RedPajama INCITE Chat 3B v1 \xB7 1K", family: "redpajama-incite-chat", params: 3e9, bytes: 16875e5, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 2140237988, f16: true, uses: ["chat"], recommended: false },
  { modelId: "stablelm-2-zephyr-1_6b-q4f16_1-MLC", label: "StableLM 2 Zephyr 1.6B", family: "stablelm-2-zephyr", params: 16e8, bytes: 9e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 2189070172, f16: true, uses: ["chat"], recommended: false },
  { modelId: "phi-2-q4f16_1-MLC-1k", label: "Phi 2 \xB7 1K", family: "phi-2", params: 278e7, bytes: 156375e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 2235532575, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3.5-2B-q4f16_1-MLC", label: "Qwen3.5 2B", family: "qwen3.5", params: 2e9, bytes: 1125e6, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 2354514493, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Hermes-3-Llama-3.2-3B-q4f16_1-MLC", label: "Hermes 3 Llama 3.2 3B", family: "hermes-3-llama-3.2", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 2373651005, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-3.2-3B-Instruct-q4f16_1-MLC", label: "Llama 3.2 3B Instruct", family: "llama-3.2", params: 321e7, bytes: 1816811105, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 2373651005, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Qwen2.5-3B-Instruct-q4f16_1-MLC", label: "Qwen2.5 3B Instruct", family: "qwen2.5", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 2626431222, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC", label: "Qwen2.5 Coder 3B Instruct", family: "qwen2.5-coder", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 2626431222, f16: true, uses: ["coding"], recommended: true },
  { modelId: "Phi-3-mini-4k-instruct-q4f16_1-MLC-1k", label: "Phi 3 Mini 4k Instruct \xB7 1K", family: "phi-3-mini-4k", params: 382e7, bytes: 214875e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 2642484920, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Phi-3.5-mini-instruct-q4f16_1-MLC-1k", label: "Phi 3.5 Mini Instruct \xB7 1K", family: "phi-3.5-mini", params: 382e7, bytes: 214875e4, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 2642484920, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Ministral-3-3B-Base-2512-q4f16_1-MLC", label: "Ministral 3 3B Base 2512", family: "ministral-3", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 3002796605, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC", label: "Ministral 3 3B Instruct 2512 BF16", family: "ministral-3", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 3002796605, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Ministral-3-3B-Reasoning-2512-q4f16_1-MLC", label: "Ministral 3 3B Reasoning 2512", family: "ministral-3", params: 3e9, bytes: 16875e5, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 3002796605, f16: true, uses: ["reasoning"], recommended: true },
  { modelId: "RedPajama-INCITE-Chat-3B-v1-q4f16_1-MLC", label: "RedPajama INCITE Chat 3B v1", family: "redpajama-incite-chat", params: 3e9, bytes: 16875e5, contextTokens: 2048, tools: false, lowResource: false, vramBytes: 3116462244, f16: true, uses: ["chat"], recommended: false },
  { modelId: "phi-2-q4f16_1-MLC", label: "Phi 2", family: "phi-2", params: 278e7, bytes: 156375e4, contextTokens: 2048, tools: false, lowResource: false, vramBytes: 3202319647, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3-4B-q4f16_1-MLC", label: "Qwen3 4B", family: "qwen3", params: 4e9, bytes: 2279167154, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 3598282916, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Phi-4-mini-instruct-q4f16_1-MLC", label: "Phi 4 Mini Instruct", family: "phi-4-mini", params: 384e7, bytes: 216e7, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 3604563886, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Phi-3-mini-4k-instruct-q4f16_1-MLC", label: "Phi 3 Mini 4k Instruct", family: "phi-3-mini-4k", params: 382e7, bytes: 214875e4, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 3850444472, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Phi-3.5-mini-instruct-q4f16_1-MLC", label: "Phi 3.5 Mini Instruct", family: "phi-3.5-mini", params: 382e7, bytes: 214875e4, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 3850444472, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Qwen3.5-4B-q4f16_1-MLC", label: "Qwen3.5 4B", family: "qwen3.5", params: 4e9, bytes: 225e7, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4055703224, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Phi-3.5-vision-instruct-q4f16_1-MLC", label: "Phi 3.5 Vision Instruct", family: "phi-3.5-vision", params: 415e7, bytes: 2334375e3, contextTokens: 4096, tools: false, lowResource: true, vramBytes: 4144161096, f16: true, uses: ["vision"], recommended: false },
  { modelId: "Hermes-2-Pro-Mistral-7B-q4f16_1-MLC", label: "Hermes 2 Pro Mistral 7B", family: "hermes-2-pro-mistral", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: true, lowResource: false, vramBytes: 4229200609, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Mistral-7B-Instruct-v0.2-q4f16_1-MLC", label: "Mistral 7B Instruct v0.2", family: "mistral", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4795546993, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Mistral-7B-Instruct-v0.3-q4f16_1-MLC", label: "Mistral 7B Instruct v0.3", family: "mistral", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4795546993, f16: true, uses: ["chat"], recommended: false },
  { modelId: "NeuralHermes-2.5-Mistral-7B-q4f16_1-MLC", label: "NeuralHermes 2.5 Mistral 7B", family: "neuralhermes-2.5-mistral", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4795546993, f16: true, uses: ["chat"], recommended: false },
  { modelId: "OpenHermes-2.5-Mistral-7B-q4f16_1-MLC", label: "OpenHermes 2.5 Mistral 7B", family: "openhermes-2.5-mistral", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4795546993, f16: true, uses: ["chat"], recommended: false },
  { modelId: "WizardMath-7B-V1.1-q4f16_1-MLC", label: "WizardMath 7B V1.1", family: "wizardmath", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 4795546993, f16: true, uses: ["math"], recommended: false },
  { modelId: "Llama-3-8B-Instruct-q4f16_1-MLC-1k", label: "Llama 3 8B Instruct \xB7 1K", family: "llama-3", params: 8e9, bytes: 45e8, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 4821708964, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-3.1-8B-Instruct-q4f16_1-MLC-1k", label: "Llama 3.1 8B Instruct \xB7 1K", family: "llama-3.1", params: 8e9, bytes: 45e8, contextTokens: 1024, tools: false, lowResource: true, vramBytes: 4821708964, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-2-7b-chat-hf-q4f16_1-MLC-1k", label: "Llama 2 7B Chat HF \xB7 1K", family: "llama-2", params: 7e9, bytes: 39375e5, contextTokens: 1024, tools: false, lowResource: false, vramBytes: 4842869228, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Hermes-3-Llama-3.1-8B-q4f16_1-MLC", label: "Hermes 3 Llama 3.1 8B", family: "hermes-3-llama-3.1", params: 803e7, bytes: 4526847881, contextTokens: 4096, tools: true, lowResource: false, vramBytes: 5112992891, f16: true, uses: ["chat"], recommended: true },
  { modelId: "Hermes-2-Pro-Llama-3-8B-q4f16_1-MLC", label: "Hermes 2 Pro Llama 3 8B", family: "hermes-2-pro-llama-3", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: true, lowResource: false, vramBytes: 5217850491, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Hermes-2-Theta-Llama-3-8B-q4f16_1-MLC", label: "Hermes 2 Theta Llama 3 8B", family: "hermes-2-theta-llama-3", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5217850491, f16: true, uses: ["chat"], recommended: false },
  { modelId: "DeepSeek-R1-Distill-Llama-8B-q4f16_1-MLC", label: "DeepSeek R1 Distill Llama 8B", family: "deepseek-r1-distill-llama", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5243928576, f16: true, uses: ["reasoning"], recommended: false },
  { modelId: "Llama-3-8B-Instruct-q4f16_1-MLC", label: "Llama 3 8B Instruct", family: "llama-3", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5243928576, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-3.1-8B-Instruct-q4f16_1-MLC", label: "Llama 3.1 8B Instruct", family: "llama-3.1", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5243928576, f16: true, uses: ["chat"], recommended: true },
  { modelId: "DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC", label: "DeepSeek R1 Distill Qwen 7B", family: "deepseek-r1-distill-qwen", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5354731602, f16: true, uses: ["reasoning"], recommended: true },
  { modelId: "Qwen2-7B-Instruct-q4f16_1-MLC", label: "Qwen2 7B Instruct", family: "qwen2", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5354731602, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2-Math-7B-Instruct-q4f16_1-MLC", label: "Qwen2 Math 7B Instruct", family: "qwen2-math", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5354731602, f16: true, uses: ["math"], recommended: false },
  { modelId: "Qwen2.5-7B-Instruct-q4f16_1-MLC", label: "Qwen2.5 7B Instruct", family: "qwen2.5", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5354731602, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC", label: "Qwen2.5 Coder 7B Instruct", family: "qwen2.5-coder", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5354731602, f16: true, uses: ["coding"], recommended: true },
  { modelId: "Qwen3-8B-q4f16_1-MLC", label: "Qwen3 8B", family: "qwen3", params: 8e9, bytes: 45e8, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 5972458209, f16: true, uses: ["chat"], recommended: false },
  { modelId: "gemma-2-9b-it-q4f16_1-MLC", label: "Gemma 2 9B IT", family: "gemma-2", params: 9e9, bytes: 50625e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 6733965558, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Qwen3.5-9B-q4f16_1-MLC", label: "Qwen3.5 9B", family: "qwen3.5", params: 9e9, bytes: 50625e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 6745499894, f16: true, uses: ["chat"], recommended: false },
  { modelId: "OLMo-2-1124-7B-Instruct-q4f16_1-MLC", label: "OLMo 2 1124 7B Instruct", family: "olmo-2-1124", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 6793734390, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-2-7b-chat-hf-q4f16_1-MLC", label: "Llama 2 7B Chat HF", family: "llama-2", params: 7e9, bytes: 39375e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 7076860396, f16: true, uses: ["chat"], recommended: false },
  { modelId: "Llama-2-13b-chat-hf-q4f16_1-MLC", label: "Llama 2 13B Chat HF", family: "llama-2", params: 13e9, bytes: 73125e5, contextTokens: 4096, tools: false, lowResource: false, vramBytes: 12387971236, f16: true, uses: ["chat"], recommended: false }
];

// src/catalogEntry.ts
var LOCAL_MODEL_USES = ["chat", "coding", "reasoning", "math", "vision", "embedding"];

// src/catalog.ts
var ENGINE_BY_FORMAT = {
  gguf: "bfi",
  onnx: "onnx"
};
var MIB = 1024 * 1024;
var WEBGPU_DEFAULT_BINDING_BYTES = 128 * MIB;
var WEBLLM_FULL_BINDING_BYTES = 1024 * MIB;
var GIB = 1024 * MIB;
function bonsai(size, params, bytes, contextTokens, layers, cpuMinMemory) {
  const model = `bonsai-${size.toLowerCase()}-q1_0`;
  return {
    ref: formatLocalModelRef("bfi", model),
    format: "gguf",
    runtime: "bfi",
    model,
    label: `Bonsai ${size} (1-bit)`,
    family: "bonsai",
    params,
    bytes,
    contextTokens,
    kv: { layers, kvHeads: 8, headDim: 128 },
    tools: true,
    uses: ["chat"],
    recommended: true,
    source: { kind: "hf-file", repo: `prism-ml/Bonsai-${size}-gguf`, file: `Bonsai-${size}-Q1_0.gguf` },
    requires: { minBufferBytes: WEBGPU_DEFAULT_BINDING_BYTES, cpu: { minDeviceMemoryBytes: cpuMinMemory } }
  };
}
var ONNX_BONSAI = [
  { size: "1.7B", params: 17e8, bytes: 9e8, file: "Bonsai-1.7B-q4-ONNX" },
  { size: "4B", params: 4e9, bytes: 22e8, file: "Bonsai-4B-q4f16-ONNX" },
  { size: "8B", params: 819e7, bytes: 44e8, file: "Bonsai-8B-q4f16-ONNX" }
];
function onnxBonsai(row) {
  const model = row.file;
  return {
    ref: formatLocalModelRef("webllm", model),
    format: "onnx",
    runtime: "webllm",
    model,
    label: `Bonsai ${row.size} (ONNX q4)`,
    family: "bonsai",
    params: row.params,
    bytes: row.bytes,
    contextTokens: 32768,
    tools: false,
    uses: ["chat"],
    recommended: false,
    source: { kind: "hf-file", repo: "prism-ml/Bonsai-ONNX", file: row.file },
    requires: { minBufferBytes: WEBGPU_DEFAULT_BINDING_BYTES }
  };
}
function localEngineFor(row) {
  return row.format ? ENGINE_BY_FORMAT[row.format] : row.runtime;
}
var ONNX_BONSAI_CATALOG = ONNX_BONSAI.map(onnxBonsai);
function webllm(entry) {
  const binding = entry.lowResource ? WEBGPU_DEFAULT_BINDING_BYTES : WEBLLM_FULL_BINDING_BYTES;
  return {
    ref: formatLocalModelRef("webllm", entry.modelId),
    runtime: "webllm",
    model: entry.modelId,
    label: entry.label,
    family: entry.family,
    params: entry.params,
    bytes: entry.bytes,
    contextTokens: entry.contextTokens,
    tools: entry.tools,
    uses: entry.uses,
    recommended: entry.recommended,
    source: { kind: "webllm", modelId: entry.modelId },
    requires: {
      ...entry.f16 ? { f16: true } : {},
      minBufferBytes: Math.max(binding, entry.bufferBytes ?? 0),
      vramBytes: entry.vramBytes
    }
  };
}
var LOCAL_MODEL_CATALOG = [
  // CPU floors: the device RAM a row needs to run without a GPU. An unreported RAM reads
  // as 2 GiB on a phone or tablet (Rust `kv_plan`), so there only 1.7B is offered, and as
  // 8 GiB on a desktop (`assumedDeviceMemoryBytes`); 4B needs 4 GiB, 8B 8 GiB — and every
  // row must also fit `cpuMemoryCeiling` (half the RAM, wasm32's cap).
  bonsai("1.7B", 17e8, 248302272, 32768, 28, 2 * GIB),
  bonsai("4B", 4e9, 572270624, 32768, 36, 4 * GIB),
  bonsai("8B", 819e7, 1158654496, 65536, 36, 8 * GIB),
  ...WEBLLM_CATALOG.map(webllm)
];
function isLocalChatModel(row) {
  return row.uses.some((use) => use !== "vision" && use !== "embedding");
}
function localCatalogModel(ref) {
  return LOCAL_MODEL_CATALOG.find((m) => m.ref === ref);
}
function localCatalogFor(runtime) {
  return LOCAL_MODEL_CATALOG.filter((m) => m.runtime === runtime && isLocalChatModel(m));
}

// src/modelStore/hfModelStore.ts
function hfResolveUrl(repo, file) {
  return `https://huggingface.co/${repo}/resolve/main/${file}`;
}
function hfRow(ref) {
  const row = localCatalogModel(ref);
  if (!row || row.source.kind !== "hf-file") throw new Error(`unknown_model: ${ref}`);
  return row;
}
var urlOf = (ref) => {
  const { source } = hfRow(ref);
  return hfResolveUrl(source.repo, source.file);
};
function createHfModelStore(options = {}) {
  const store = options.store ?? createCacheStorageModelStore(options.caches ? { caches: options.caches } : {});
  return {
    async status(ref) {
      try {
        return await store.has(urlOf(ref)) ? "ready" : "absent";
      } catch (e) {
        options.onFailure?.("cache_lookup", e);
        return "absent";
      }
    },
    async download(ref, onProgress, signal) {
      await downloadModel(
        store,
        urlOf(ref),
        { url: urlOf(ref), bytes: hfRow(ref).bytes },
        {
          ...options.fetch ? { fetch: options.fetch } : {},
          ...onProgress ? { onProgress } : {},
          ...signal ? { signal } : {},
          ...options.onFailure ? { onFailure: options.onFailure } : {}
        }
      );
    },
    async remove(ref) {
      await store.delete(urlOf(ref));
    },
    async open(ref) {
      const opened = await store.open(urlOf(ref));
      if (!opened) throw new Error(`model_not_downloaded: ${ref}`);
      return { stream: opened.stream, bytes: opened.bytes || hfRow(ref).bytes };
    }
  };
}

// src/bfiLimits.generated.ts
var BFI_CPU_LIMITS = {
  cpuKvBudgetBytes: 536870912,
  cpuWorkingSetBytes: 268435456,
  wasm32MemoryBytes: 4294967296,
  deviceMemoryShareDivisor: 2,
  assumedDeviceMemoryBytes: 2147483648,
  assumedDesktopMemoryBytes: 8589934592
};

// src/fit.ts
var VRAM_PER_MAX_BUFFER = 8;
var MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|Opera Mini|IEMobile/i;
function isMobileDevice(nav) {
  if (!nav) return false;
  const hinted = nav.userAgentData?.mobile;
  if (typeof hinted === "boolean") return hinted;
  const ua = nav.userAgent ?? "";
  return MOBILE_UA.test(ua) || /Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}
function assumedDeviceMemoryBytes(nav = globalThis.navigator) {
  return isMobileDevice(nav) ? BFI_CPU_LIMITS.assumedDeviceMemoryBytes : BFI_CPU_LIMITS.assumedDesktopMemoryBytes;
}
function cpuMemoryCeiling(deviceMemoryBytes) {
  const device = deviceMemoryBytes && deviceMemoryBytes > 0 ? deviceMemoryBytes : assumedDeviceMemoryBytes();
  return Math.min(BFI_CPU_LIMITS.wasm32MemoryBytes, Math.floor(device / BFI_CPU_LIMITS.deviceMemoryShareDivisor));
}
function deviceMemoryFit(availableBytes, requiredBytes) {
  if (availableBytes === null || availableBytes === void 0) return { fits: true };
  if (availableBytes >= requiredBytes) return { fits: true };
  return { fits: false, availableBytes, requiredBytes };
}
function webGpuFit(model, support) {
  if (!support.supported) {
    return { fits: false, reason: "webgpu_unavailable", ...support.reason ? { detail: support.reason } : {} };
  }
  if (model.requires.f16 && !support.f16) return { fits: false, reason: "shader_f16_unavailable" };
  const bindingBytes = support.maxStorageBufferBindingSizeBytes ?? support.maxBufferBytes;
  if (bindingBytes < model.requires.minBufferBytes) return { fits: false, reason: "buffer_too_small" };
  const { vramBytes } = model.requires;
  const maxBuffer = support.maxBufferSizeBytes;
  if (vramBytes && maxBuffer && vramBytes > maxBuffer * VRAM_PER_MAX_BUFFER) return { fits: false, reason: "vram_too_small" };
  return { fits: true, backend: "webgpu" };
}
function cpuFits(model, cpu) {
  const floor = model.requires.cpu?.minDeviceMemoryBytes;
  if (floor === void 0 || !cpu.supported) return false;
  if ((cpu.deviceMemoryBytes ?? assumedDeviceMemoryBytes()) < floor) return false;
  const need = model.bytes + (cpu.kvBudgetBytes ?? BFI_CPU_LIMITS.cpuKvBudgetBytes) + BFI_CPU_LIMITS.cpuWorkingSetBytes;
  return need <= (cpu.maxMemoryBytes ?? cpuMemoryCeiling(cpu.deviceMemoryBytes));
}
function localModelFit(model, support) {
  const gpu = webGpuFit(model, support);
  if (gpu.fits) return gpu;
  const cpu = support.backends?.cpu;
  if (!model.requires.cpu || !cpu?.supported) return gpu;
  if (cpuFits({ requires: model.requires, bytes: model.bytes ?? 0 }, cpu)) return { fits: true, backend: "cpu" };
  return { fits: false, reason: "memory_insufficient" };
}

// src/modelStore/localModelStore.ts
var BUILT_IN_POLL_MS = 3e3;
function backendFor(row, options) {
  const { hf, webllm: webllm2, builtIn } = options;
  if (row.source.kind === "browser") {
    return builtIn ? { ready: async () => (await builtIn.entry())?.state === "ready", download: (_r, onProgress, signal) => builtIn.download(onProgress, signal), remove: async () => void 0 } : void 0;
  }
  if (row.source.kind === "hf-file") {
    return hf ? {
      ready: async (r) => await hf.status(r.ref) === "ready",
      download: (r, onProgress, signal) => hf.download(r.ref, onProgress, signal),
      remove: (r) => hf.remove(r.ref)
    } : void 0;
  }
  const { modelId } = row.source;
  return webllm2 ? {
    ready: () => webllm2.has(modelId),
    download: (_r, onProgress, signal) => webllm2.download(modelId, onProgress, signal),
    remove: () => webllm2.remove(modelId)
  } : void 0;
}
function createLocalModelStore(options) {
  const catalog = options.catalog ?? LOCAL_MODEL_CATALOG;
  const listeners = /* @__PURE__ */ new Set();
  const inFlight = /* @__PURE__ */ new Map();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const changed = () => {
    for (const engine of options.engines ?? []) engine.invalidate();
    emit();
  };
  let builtInRow;
  let builtInPoll;
  const rowOf = (ref) => {
    const row = catalog.find((m) => m.ref === ref) ?? (builtInRow?.ref === ref ? builtInRow : void 0);
    if (!row) throw new Error(`unknown_model: ${ref}`);
    return row;
  };
  async function describe(row, supports) {
    const pending = inFlight.get(row.ref);
    if (pending) return { ...row, state: "downloading", progress: pending.progress };
    const backend = backendFor(row, options);
    const support = supports.get(row.runtime);
    if (!backend || !support) return { ...row, state: "unsupported", reason: "engine_unavailable" };
    const fit = localModelFit(row, support);
    const ready = await backend.ready(row).catch((e) => {
      options.onFailure?.(row.runtime, "cache_lookup", e);
      return false;
    });
    if (!fit.fits) return { ...row, state: "unsupported", reason: fit.reason, ...ready ? { downloaded: true } : {} };
    return { ...row, state: ready ? "ready" : "absent", backend: fit.backend };
  }
  async function describeBuiltIn() {
    const entry = await options.builtIn?.entry().catch((e) => {
      options.onFailure?.("browser", "cache_lookup", e);
      return null;
    });
    builtInRow = entry?.row;
    if (!entry) return [];
    const pending = inFlight.get(entry.row.ref);
    if (pending) return [{ ...entry.row, state: "downloading", progress: pending.progress }];
    if (entry.state === "downloading" && !builtInPoll && listeners.size > 0) {
      builtInPoll = setTimeout(() => {
        builtInPoll = void 0;
        changed();
      }, BUILT_IN_POLL_MS);
    }
    return [{ ...entry.row, state: entry.state === "ready" ? "ready" : entry.state === "downloading" ? "downloading" : "absent" }];
  }
  return {
    async listLocalModels() {
      const runtimes = [...new Set(catalog.map((m) => m.runtime))];
      const answers = await Promise.all(
        runtimes.map(async (runtime) => {
          const probe = options.support[runtime];
          return [runtime, probe ? await probe() : null];
        })
      );
      const supports = new Map(answers);
      const [rows, builtIn] = await Promise.all([
        Promise.all(catalog.map((row) => describe(row, supports))),
        describeBuiltIn()
      ]);
      return [...rows, ...builtIn];
    },
    download(ref, onProgress, signal) {
      const existing = inFlight.get(ref);
      if (existing) return existing.done;
      const row = rowOf(ref);
      const backend = backendFor(row, options);
      if (!backend) return Promise.reject(new Error(`engine_unavailable: ${row.runtime}`));
      const entry = { progress: 0, done: Promise.resolve() };
      entry.done = backend.download(
        row,
        (fraction) => {
          entry.progress = fraction;
          onProgress?.(fraction);
          emit();
        },
        signal
      ).finally(() => {
        inFlight.delete(ref);
        changed();
      });
      inFlight.set(ref, entry);
      emit();
      return entry.done;
    },
    async remove(ref) {
      const row = rowOf(ref);
      await backendFor(row, options)?.remove(row);
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

// src/modelStore/deferredLocalModelStore.ts
function deferredLocalModelStore(store) {
  const resolved = async () => store();
  return {
    listLocalModels: async () => (await resolved()).listLocalModels(),
    download: async (ref, onProgress, signal) => (await resolved()).download(ref, onProgress, signal),
    remove: async (ref) => (await resolved()).remove(ref),
    subscribe(listener) {
      let unsubscribe;
      let gone = false;
      void resolved().then((real) => {
        if (!gone) unsubscribe = real.subscribe(listener);
      });
      return () => {
        gone = true;
        unsubscribe?.();
      };
    }
  };
}

// src/endpoint.ts
function normalizeLocalBaseUrl(raw) {
  return raw.trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
}
function localChatCompletionsUrl(baseUrl) {
  return `${normalizeLocalBaseUrl(baseUrl)}/v1/chat/completions`;
}
function localModelsUrl(baseUrl) {
  return `${normalizeLocalBaseUrl(baseUrl)}/v1/models`;
}
var GATEWAY_COMPLETIONS_PATH = "/llm/v1/chat/completions";
var LOCAL_COMPLETIONS_PATH = "/v1/chat/completions";
function rewriteToLocalUrl(url) {
  return url.endsWith(GATEWAY_COMPLETIONS_PATH) ? `${url.slice(0, -GATEWAY_COMPLETIONS_PATH.length)}${LOCAL_COMPLETIONS_PATH}` : url;
}
async function fetchLocal(endpoint, fetchImpl, url, init) {
  const request2 = { ...init, redirect: "error" };
  const credential = endpoint.credential;
  if (!credential) return fetchImpl(url, request2);
  const send = (token2) => fetchImpl(url, { ...request2, headers: withBearer(init.headers, token2) });
  const token = await credential();
  const res = await send(token);
  if (res.status !== 401 || !token) return res;
  const replacement = await credential(token);
  if (!replacement || replacement === token) return res;
  await res.body?.cancel().catch(() => void 0);
  return send(replacement);
}
function withBearer(headers, token) {
  const out = {};
  new Headers(headers).forEach((value, key) => {
    if (key !== "authorization") out[key] = value;
  });
  if (token) out.authorization = `Bearer ${token}`;
  return out;
}
function localAuthHeaders(endpoint) {
  return endpoint.token ? { authorization: `Bearer ${endpoint.token}` } : {};
}
function matchLocalChatEndpoint(endpoints, url) {
  for (const { id: provider } of HTTP_LOCAL_RUNTIMES) {
    const endpoint = endpoints[provider];
    if (endpoint && endpoint.baseUrl.trim().length > 0 && localChatCompletionsUrl(endpoint.baseUrl) === url) {
      return { provider, endpoint };
    }
  }
  return null;
}

// src/discovery.ts
var BFI_DISCOVERY_RELATIVE_PATH = ".builderforce/bfi.json";
var BFI_DISCOVERY_ENV = "BFI_DISCOVERY";
function parseBfiDiscovery(raw) {
  if (!raw || typeof raw !== "object") return null;
  const { port, token } = raw;
  if (typeof port !== "number" || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  const bearer = typeof token === "string" ? token.trim() : "";
  return { baseUrl: `http://127.0.0.1:${port}`, ...bearer ? { token: bearer } : {} };
}

// src/probe.ts
function isServableLocalModel(m) {
  return m.state === void 0 || m.state === "ready";
}
function localModelLabel(row, runtimeId) {
  const runtime = localRuntime(runtimeId);
  return runtime.labelFromProbe && row?.label || runtime.label;
}
var DEFAULT_PROBE_TIMEOUT_MS = 2e3;
async function fetchJson(fetchImpl, url, init, timeoutMs) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: abort.signal, redirect: "error" });
    if (!res.ok) return void 0;
    return await res.json();
  } catch {
    return void 0;
  } finally {
    clearTimeout(timer);
  }
}
function catalogRows(json) {
  const data = json?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry) => {
    const { id, owned_by } = entry ?? {};
    if (typeof id !== "string" || id.length === 0) return [];
    return [{ id, ...typeof owned_by === "string" ? { ownedBy: owned_by } : {} }];
  });
}
async function ollamaCard(fetchImpl, endpoint, model, timeoutMs) {
  const json = await fetchJson(
    fetchImpl,
    `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/show`,
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...localAuthHeaders(endpoint) },
      body: JSON.stringify({ model, name: model })
    },
    timeoutMs
  );
  if (!json || typeof json !== "object") return void 0;
  const { capabilities, model_info, parameters } = json;
  const caps = Array.isArray(capabilities) ? capabilities.filter((c) => typeof c === "string") : void 0;
  let contextTokens;
  if (model_info && typeof model_info === "object") {
    for (const [key, value] of Object.entries(model_info)) {
      if (key.endsWith(".context_length") && typeof value === "number" && value > 0) contextTokens = value;
    }
  }
  const numCtx = typeof parameters === "string" ? Number(/^\s*num_ctx\s+(\d+)\s*$/m.exec(parameters)?.[1]) : NaN;
  return {
    ...caps ? { capabilities: caps } : {},
    ...contextTokens ? { contextTokens } : {},
    ...numCtx > 0 ? { numCtx } : {}
  };
}
var OLLAMA_DEFAULT_CONTEXT_TOKENS = 4096;
async function ollamaLoadedWindows(fetchImpl, endpoint, timeoutMs) {
  const loaded = /* @__PURE__ */ new Map();
  for (const entry of await ollamaLoadedModels(fetchImpl, endpoint, timeoutMs)) {
    if (!entry.contextLength) continue;
    for (const id of entry.ids) loaded.set(id, entry.contextLength);
  }
  return loaded;
}
async function ollamaLoadedModels(fetchImpl, endpoint, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  const json = await fetchJson(
    fetchImpl,
    `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/ps`,
    { headers: { accept: "application/json", ...localAuthHeaders(endpoint) } },
    timeoutMs
  );
  const models = json?.models;
  if (!Array.isArray(models)) return [];
  return models.flatMap((entry) => {
    const { name, model, digest, context_length } = entry ?? {};
    const ids = [name, model].filter((id) => typeof id === "string" && id.length > 0);
    if (ids.length === 0) return [];
    return [{
      ids,
      ...typeof digest === "string" && digest.length > 0 ? { digest } : {},
      ...typeof context_length === "number" && context_length > 0 ? { contextLength: context_length } : {}
    }];
  });
}
async function ollamaResidentModel(fetchImpl, endpoint, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  const loaded = await ollamaLoadedWindows(fetchImpl, endpoint, timeoutMs);
  return loaded.keys().next().value;
}
function servedWindow(card, loaded) {
  const window = card.numCtx ?? loaded ?? OLLAMA_DEFAULT_CONTEXT_TOKENS;
  return Math.min(window, card.contextTokens ?? window);
}
async function probeRuntime(fetchImpl, provider, endpoint, options) {
  const runtime = localRuntime(provider);
  const ownedBy = /* @__PURE__ */ new Map();
  const json = await fetchJson(
    fetchImpl,
    localModelsUrl(endpoint.baseUrl),
    { headers: { accept: "application/json", ...localAuthHeaders(endpoint) } },
    options.timeoutMs
  );
  if (json === void 0) return { probe: { provider, endpoint, reachable: false, models: [] }, ownedBy };
  const rows = catalogRows(json);
  const loaded = runtime.tools === "probe" && options.capabilities ? await ollamaLoadedWindows(fetchImpl, endpoint, options.timeoutMs) : /* @__PURE__ */ new Map();
  const models = await Promise.all(
    rows.map(async ({ id, ownedBy: owner }) => {
      ownedBy.set(id, owner);
      const base = { ref: formatLocalModelRef(provider, id), provider, model: id };
      if (runtime.tools === "all") return { ...base, tools: true };
      if (runtime.tools === "unknown" || !options.capabilities) return base;
      const card = await ollamaCard(fetchImpl, endpoint, id, options.timeoutMs);
      if (!card) return base;
      if (card.capabilities && !card.capabilities.includes("completion") && card.capabilities.includes("embedding")) {
        return null;
      }
      return {
        ...base,
        ...card.capabilities?.includes("tools") ? { tools: true } : {},
        contextTokens: servedWindow(card, loaded.get(id))
      };
    })
  );
  return {
    probe: { provider, endpoint, reachable: true, models: models.filter((m) => m !== null) },
    ownedBy
  };
}
async function probeLocalRuntimes(fetchImpl, endpoints, options = {}) {
  const resolved = {
    timeoutMs: options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS,
    capabilities: options.capabilities ?? false
  };
  const targets = HTTP_LOCAL_RUNTIMES.filter(
    (r) => r.catalog === "probe" && (endpoints[r.id]?.baseUrl.trim().length ?? 0) > 0
  );
  const results = await Promise.all(targets.map((r) => probeRuntime(fetchImpl, r.id, endpoints[r.id], resolved)));
  const probed = new Set(targets.map((r) => r.id));
  return results.map(({ probe, ownedBy }) => ({
    ...probe,
    models: probe.models.filter((m) => {
      const owner = LOCAL_RUNTIMES.find((r) => r.ownedBy !== void 0 && r.ownedBy === ownedBy.get(m.model));
      return !owner || owner.id === probe.provider || !probed.has(owner.id);
    })
  }));
}
function createLocalRuntimeProber(fetchImpl, config = {}) {
  const ttlMs = config.ttlMs ?? 15e3;
  const now = config.now ?? (() => Date.now());
  let memo;
  return {
    probe(endpoints, options = {}) {
      const key = JSON.stringify(LOCAL_RUNTIMES.map((r) => endpoints[r.id] ?? null));
      const at = now();
      if (!options.fresh && memo && memo.key === key && at - memo.at < ttlMs) return memo.value;
      const value = probeLocalRuntimes(fetchImpl, endpoints, config);
      memo = { key, at, value };
      return value;
    },
    invalidate() {
      memo = void 0;
    }
  };
}

// src/catalogView.ts
function onDeviceRuntime(model) {
  const parsed = parseLocalModelRef(model);
  return parsed && localRuntime(parsed.provider).onDevice ? parsed.provider : null;
}
function localCatalogView(base) {
  return {
    vendorOf: (model) => {
      const runtime = onDeviceRuntime(model);
      return runtime ? `local/${runtime}` : base?.vendorOf(model) ?? "unknown";
    },
    // FREE: it costs the tenant nothing, so tier-only ordering agrees with the price.
    tierOf: (model) => onDeviceRuntime(model) ? "FREE" : base?.tierOf(model),
    priceOf: (model) => onDeviceRuntime(model) ? void 0 : base?.priceOf?.(model),
    residencyOf: (model) => onDeviceRuntime(model) ? "local" : base?.residencyOf?.(model) ?? "cloud"
  };
}

// src/catalogPicker.ts
var LOCAL_PICKER_GROUPS = ["tools", "chat", "coding", "reasoning", "math"];
function localPickerGroup(row) {
  if (row.tools) return "tools";
  for (const group of ["coding", "reasoning", "math"]) if (row.uses.includes(group)) return group;
  return "chat";
}
function localPickerView(rows, options = {}) {
  const { fits = () => true, pinned = () => false } = options;
  const byGroup = /* @__PURE__ */ new Map();
  const more = [];
  const hidden = [];
  for (const row of rows) {
    if (!isLocalChatModel(row)) continue;
    const held = pinned(row);
    if (!fits(row) && !held) {
      hidden.push(row);
      continue;
    }
    if (!row.recommended && !held) {
      more.push(row);
      continue;
    }
    const group = localPickerGroup(row);
    byGroup.set(group, [...byGroup.get(group) ?? [], row]);
  }
  const groups = LOCAL_PICKER_GROUPS.flatMap((group) => {
    const listed = byGroup.get(group);
    return listed ? [{ group, rows: listed }] : [];
  });
  return { groups, more, hidden };
}

// src/weightBytes.ts
function bytesPerParam(quantization) {
  switch (quantization) {
    case "q4":
      return 0.5;
    case "q5":
      return 0.625;
    case "q8":
      return 1;
    case "fp16":
      return 2;
    default:
      return 0.5;
  }
}
function estimateWeightBytes(paramsB, quantization, headroom = 1.2) {
  const params = Number.isFinite(paramsB) && paramsB > 0 ? paramsB : 0;
  return Math.round(params * 1e9 * bytesPerParam(quantization) * Math.max(1, headroom));
}

// src/plan.ts
function localModelUnfitReason(model, workload) {
  if (workload.agentic && model.tools !== true) return "tools";
  if (model.contextTokens !== void 0 && model.contextTokens < workload.inputTokens + workload.outputTokens) {
    return "context";
  }
  return null;
}
function localFirstPlan(input) {
  const onDevice = new Set(LOCAL_RUNTIMES.filter((r) => r.onDevice).map((r) => r.id));
  const rank = (id) => LOCAL_RUNTIMES.find((r) => r.id === id)?.automaticRank ?? Number.POSITIVE_INFINITY;
  const candidates = input.probes.filter((p) => p.reachable && onDevice.has(p.provider)).sort((a, b) => rank(a.provider) - rank(b.provider)).flatMap(
    (p) => p.models.filter((m) => isServableLocalModel(m) && localModelUnfitReason(m, input.workload) === null).map((m) => ({
      kind: "local",
      ref: m.ref,
      provider: p.provider,
      model: m.model,
      endpoint: p.endpoint
    }))
  );
  const preferredRef = canonicalLocalModelRef(input.preferred);
  const preferredIndex = preferredRef ? candidates.findIndex((c) => c.kind === "local" && c.ref === preferredRef) : -1;
  if (preferredIndex > 0) candidates.unshift(...candidates.splice(preferredIndex, 1));
  const local = candidates.slice(0, Math.max(0, input.maxLocalAttempts ?? 1));
  const attemptOf = ({ placement: _placement, ...account }) => ({ kind: "local", ...account });
  const accounts = input.accounts ?? [];
  const lead = accounts.filter((a) => a.placement !== "trail").map(attemptOf);
  const trail = accounts.filter((a) => a.placement === "trail").map(attemptOf);
  const cloud = input.cloud ? [{ kind: "cloud", ...input.cloud.model ? { model: input.cloud.model } : {} }] : [];
  if (input.accountFirst && trail.length > 0 && cloud.length > 0) {
    return [...local, ...lead, { kind: "cloud", routingMode: "byo_pool" }, ...trail, ...cloud];
  }
  return [...local, ...lead, ...cloud, ...trail];
}

// src/failover.ts
var LocalFirstUnavailableError = class extends Error {
  constructor() {
    super("local_first_unavailable: no local model fits this call and no cloud fallback is available");
    this.name = "LocalFirstUnavailableError";
  }
};
async function runLocalFirst(plan, run, options = {}) {
  if (plan.length === 0) throw new LocalFirstUnavailableError();
  const attempts = [];
  const record = (entry) => {
    attempts.push(entry);
    options.onAttempt?.(entry);
  };
  for (let i = 0; i < plan.length; i++) {
    const attempt = plan[i];
    const isLast = i === plan.length - 1;
    const state = { committed: false };
    try {
      const result = await run(attempt, () => {
        state.committed = true;
      });
      if (state.committed || isLast || (options.accept?.(result) ?? true)) {
        record({ attempt, outcome: "served" });
        return { result, served: attempt, attempts };
      }
      record({ attempt, outcome: "refused", detail: "empty_response" });
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      record({ attempt, outcome: "failed", detail });
      if (options.signal?.aborted || state.committed || isLast) throw e;
    }
  }
  throw new LocalFirstUnavailableError();
}

// src/logprobs.ts
var LOGPROB_ENGINE_ORDER = ["bfi-serve", "webllm", "ollama"];
var CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function labelLogprobsRequest(prompt, labels, maxTopLogprobs) {
  const coded = labels.slice(0, CODES.length);
  const table = coded.map((label, i) => `${CODES[i]} = ${label}`).join("\n");
  return {
    messages: [
      { role: "system", content: "You are a classifier. Reply with one capital letter and nothing else." },
      { role: "user", content: `${prompt}

Codes:
${table}

Reply with the code of the one label that fits.` }
    ],
    max_tokens: 1,
    temperature: 0,
    stream: false,
    logprobs: true,
    top_logprobs: Math.max(1, Math.min(maxTopLogprobs, coded.length))
  };
}
function readLabelLogprobs(body, labels) {
  const first = body?.choices?.[0]?.logprobs?.content?.[0]?.top_logprobs;
  const out = {};
  if (!Array.isArray(first)) return out;
  for (const alt of first) {
    const { token, logprob } = alt ?? {};
    if (typeof token !== "string" || typeof logprob !== "number" || !Number.isFinite(logprob)) continue;
    const code = token.trim().toUpperCase();
    const i = code.length === 1 ? CODES.indexOf(code) : -1;
    const label = i >= 0 ? labels[i] : void 0;
    if (label !== void 0 && (out[label] === void 0 || logprob > out[label])) out[label] = logprob;
  }
  return out;
}
function httpLogprobEngine(runtime, endpoint, options) {
  return {
    runtime,
    warm: () => !!options.model(),
    maxTopLogprobs: options.maxTopLogprobs ?? 20,
    async complete(body, signal) {
      const model = options.model();
      if (!model) return void 0;
      const res = await fetchLocal(endpoint, options.fetch, localChatCompletionsUrl(endpoint.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...localAuthHeaders(endpoint) },
        body: JSON.stringify({ ...body, model }),
        ...signal ? { signal } : {}
      });
      return res.ok ? res.json() : void 0;
    }
  };
}
function createLogprobPort(engines) {
  const rank = (e) => {
    const i = LOGPROB_ENGINE_ORDER.indexOf(e.runtime);
    return i < 0 ? LOGPROB_ENGINE_ORDER.length : i;
  };
  const ordered = [...engines].sort((a, b) => rank(a) - rank(b));
  return {
    warm: () => ordered.some((e) => e.warm()),
    async logprobs(prompt, labels, signal) {
      for (const engine of ordered) {
        if (signal?.aborted) break;
        if (!engine.warm()) continue;
        try {
          const body = await engine.complete(labelLogprobsRequest(prompt, labels, engine.maxTopLogprobs), signal);
          const scored = readLabelLogprobs(body, labels);
          if (Object.keys(scored).length > 0) return scored;
        } catch {
        }
      }
      return {};
    }
  };
}
function residentModelTracker(read, ttlMs = 15e3, now = Date.now) {
  let current;
  let at = Number.NEGATIVE_INFINITY;
  let inFlight = false;
  return () => {
    if (!inFlight && now() - at >= ttlMs) {
      inFlight = true;
      at = now();
      read().then((model) => {
        current = model;
      }, () => {
        current = void 0;
      }).finally(() => {
        inFlight = false;
      });
    }
    return current;
  };
}

// src/embed.ts
var DIMS_PROBE = "dimensions";
var OLLAMA_EMBED_TIMEOUT_MS = 6e4;
async function ollamaResidentEmbedModel(fetchImpl, endpoint, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  for (const loaded of await ollamaLoadedModels(fetchImpl, endpoint, timeoutMs)) {
    const model = loaded.ids[0];
    const card = await ollamaCard(fetchImpl, endpoint, model, timeoutMs);
    if (card?.capabilities?.includes("embedding")) return { model, ...loaded.digest ? { digest: loaded.digest } : {} };
  }
  return void 0;
}
async function ollamaEmbed(fetchImpl, endpoint, model, texts, timeoutMs = OLLAMA_EMBED_TIMEOUT_MS) {
  if (texts.length === 0) return [];
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetchLocal(endpoint, fetchImpl, `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/embed`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...localAuthHeaders(endpoint) },
      body: JSON.stringify({ model, input: texts }),
      signal: abort.signal
    });
    if (!res.ok) throw new Error(`ollama embed ${model}: HTTP ${res.status}`);
    const rows = (await res.json()).embeddings;
    if (!Array.isArray(rows) || rows.length !== texts.length) throw new Error(`ollama embed ${model}: expected ${texts.length} vectors`);
    return rows.map((row) => {
      if (!Array.isArray(row) || row.some((x) => typeof x !== "number")) throw new Error(`ollama embed ${model}: malformed vector`);
      return Float32Array.from(row);
    });
  } finally {
    clearTimeout(timer);
  }
}
function ollamaEmbedFingerprint(resident, dims) {
  return `ollama:${resident.model}${resident.digest ? `@${resident.digest.slice(0, 12)}` : ""}:${dims}`;
}
async function ollamaEmbedder(fetchImpl, endpoint, resident) {
  const probe = await ollamaEmbed(fetchImpl, endpoint, resident.model, [DIMS_PROBE]).catch(() => void 0);
  const dims = probe?.[0]?.length ?? 0;
  if (dims <= 0) return void 0;
  return {
    fingerprint: ollamaEmbedFingerprint(resident, dims),
    dims,
    async embed(texts) {
      const out = await ollamaEmbed(fetchImpl, endpoint, resident.model, texts);
      for (const v of out) if (v.length !== dims) throw new Error(`ollama embed ${resident.model}: ${v.length} dims, expected ${dims}`);
      return out;
    }
  };
}
function ollamaEmbedderSource(fetchImpl, endpoint) {
  const resident = residentModelTracker(() => ollamaResidentEmbedModel(fetchImpl, endpoint));
  const keyOf = (r) => `${r.model}@${r.digest ?? ""}`;
  const ports = /* @__PURE__ */ new Map();
  return {
    id: "ollama",
    warm: () => resident() !== void 0,
    port() {
      const now = resident();
      if (!now) return void 0;
      const key = keyOf(now);
      let port = ports.get(key);
      if (!port) {
        port = ollamaEmbedder(fetchImpl, endpoint, now);
        ports.clear();
        ports.set(key, port);
        const asked = port;
        void asked.then((p) => {
          if (!p && ports.get(key) === asked) ports.delete(key);
        });
      }
      return port;
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BFI_CPU_LIMITS,
  BFI_DISCOVERY_ENV,
  BFI_DISCOVERY_RELATIVE_PATH,
  BFI_ENGINE_BASE_URL,
  BROWSER_ENGINE_BASE_URL,
  DEFAULT_PROBE_TIMEOUT_MS,
  ENGINE_BY_FORMAT,
  GATEWAY_ATTEMPT_TARGET,
  GATEWAY_COMPLETIONS_PATH,
  HOST_FALLBACK_RUNTIMES,
  HTTP_LOCAL_RUNTIMES,
  LEGACY_RUNTIME_IDS,
  LOCAL_COMPLETIONS_PATH,
  LOCAL_MODEL_CACHE,
  LOCAL_MODEL_CATALOG,
  LOCAL_MODEL_PREFIX,
  LOCAL_MODEL_USES,
  LOCAL_PICKER_GROUPS,
  LOCAL_RUNTIMES,
  LOCAL_RUNTIME_IDS,
  LOGPROB_ENGINE_ORDER,
  LocalFirstUnavailableError,
  OLLAMA_EMBED_TIMEOUT_MS,
  ONNX_BONSAI_CATALOG,
  ON_DEVICE_RUNTIME_IDS,
  SERVER_STAMPED_RUNTIME_IDS,
  VRAM_PER_MAX_BUFFER,
  WEBLLM_ENGINE_BASE_URL,
  assumedDeviceMemoryBytes,
  bytesPerParam,
  canonicalLocalModelRef,
  clientPinOf,
  cpuMemoryCeiling,
  createCacheStorageModelStore,
  createHfModelStore,
  createIdbModelStore,
  createLocalModelStore,
  createLocalRuntimeProber,
  createLogprobPort,
  createMemoryModelStore,
  createPushStream,
  deferredLocalModelStore,
  deviceMemoryFit,
  downloadModel,
  estimateWeightBytes,
  fetchLocal,
  formatLocalModelRef,
  hfResolveUrl,
  hostedCatalogId,
  hostedDirectRef,
  httpLogprobEngine,
  idbDone,
  idbRequest,
  isLocalChatModel,
  isLocalModelRef,
  isLocalRuntimeId,
  isOnDeviceRuntimeId,
  isServableLocalModel,
  isServerStampedRuntimeId,
  labelLogprobsRequest,
  lazyIdbStore,
  localAuthHeaders,
  localCatalogFor,
  localCatalogModel,
  localCatalogView,
  localChatCompletionsUrl,
  localEngineFor,
  localFirstPlan,
  localModelFit,
  localModelLabel,
  localModelUnfitReason,
  localModelsUrl,
  localPickerGroup,
  localPickerView,
  localRuntime,
  matchLocalChatEndpoint,
  normalizeLocalBaseUrl,
  normalizeLocalRuntimeId,
  ollamaEmbed,
  ollamaEmbedFingerprint,
  ollamaEmbedder,
  ollamaEmbedderSource,
  ollamaLoadedModels,
  ollamaResidentEmbedModel,
  ollamaResidentModel,
  openIdbStore,
  parseBfiDiscovery,
  parseLocalModelRef,
  pricedId,
  probeLocalRuntimes,
  readLabelLogprobs,
  residentModelTracker,
  rewriteToLocalUrl,
  runLocalFirst,
  runsOnDevice,
  servedIdentity,
  servedOnDevice,
  servedRef
});
//# sourceMappingURL=index.cjs.map