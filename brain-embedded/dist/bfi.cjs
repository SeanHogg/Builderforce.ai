"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/pageEngines/bfiLoader.ts
var bfiLoader_exports = {};
__export(bfiLoader_exports, {
  BFI_THREADS_START_TIMEOUT_MS: () => BFI_THREADS_START_TIMEOUT_MS,
  BfiThreadsError: () => BfiThreadsError,
  bfiSupportWithoutWasm: () => bfiSupportWithoutWasm,
  createBfiEmbedder: () => createBfiEmbedder,
  createBfiEngine: () => createBfiEngine,
  forgetBfiWeb: () => forgetBfiWeb,
  hfResolveUrl: () => hfResolveUrl,
  isBfiThreadsError: () => isBfiThreadsError,
  isWasmTrap: () => isWasmTrap,
  loadBfiWeb: () => loadBfiWeb,
  runBfiWorker: () => runBfiWorker,
  serveEngineWorker: () => serveEngineWorker,
  servePageEngines: () => servePageEngines
});
module.exports = __toCommonJS(bfiLoader_exports);
var import_device4 = require("@seanhogg/builderforce-memory-engine/device");

// src/pageEngines/webgpu.ts
var import_device = require("@seanhogg/builderforce-memory-engine/device");

// src/pageEngines/types.ts
var PageEngineError = class extends Error {
  status;
  code;
  constructor(status, code, message2 = code) {
    super(message2);
    this.name = "PageEngineError";
    this.status = status;
    this.code = code;
  }
};
var abortReason = (signal) => signal.reason ?? new DOMException("Aborted", "AbortError");
var errorMessage = (e) => e instanceof Error ? e.message : String(e);
function memoizedProbe(runtime, run, config = {}) {
  const ttlMs = config.ttlMs ?? PAGE_ENGINE_PROBE_TTL_MS;
  const now2 = config.now ?? (() => Date.now());
  let memo;
  return {
    probe(options = {}) {
      const at = now2();
      if (!options.fresh && memo && at - memo.at < ttlMs) return memo.value;
      const value = run().catch((e) => {
        reportPageEngineFailure(runtime, "probe", e);
        return null;
      });
      memo = { at, value };
      return value;
    },
    invalidate() {
      memo = void 0;
    }
  };
}
var PAGE_ENGINE_PROBE_TTL_MS = 3e4;

// src/pageEngines/engineFailure.ts
function reportPageEngineFailure(runtime, stage, error) {
  console.warn(`BuilderForce page engine: ${runtime} ${stage} failed (${errorMessage(error)})`);
}
function reportPageEngineDecision(runtime, stage, reasoning) {
  console.info(`BuilderForce page engine: ${runtime} ${stage}: ${reasoning.join("; ")}`);
}

// src/pageEngines/webgpu.ts
var supportOf = (probe) => ({
  contractVersion: 2,
  supported: probe.supported,
  ...probe.supported ? {} : { reason: probe.reason },
  f16: probe.f16,
  maxBufferBytes: probe.maxBufferSizeBytes,
  maxBufferSizeBytes: probe.maxBufferSizeBytes,
  maxStorageBufferBindingSizeBytes: probe.maxStorageBufferBindingSizeBytes,
  requestedPowerPreference: probe.powerPreference
});
async function webGpuSupport(gpu, timeoutMs = import_device.WEBGPU_ADAPTER_TIMEOUT_MS) {
  const probe = await (0, import_device.probeWebGpuAdapter)({ timeoutMs, ...gpu !== void 0 ? { gpu } : {} });
  if (probe.error !== void 0) reportPageEngineFailure("webllm", "support", probe.error);
  return supportOf(probe);
}

// ../packages/local-inference/src/runtimes.ts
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
  "k3.1-pro": "moonshotai/kimi-k3.1-pro",
  "k3.1-pro-highspeed": "moonshotai/kimi-k3.1-pro-highspeed",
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
var ON_DEVICE_RUNTIME_IDS = LOCAL_RUNTIMES.filter((r) => r.onDevice).map(
  (r) => r.id
);
var SERVER_STAMPED_RUNTIME_IDS = LOCAL_RUNTIMES.filter((r) => r.serverStamped).map(
  (r) => r.id
);
var HOST_FALLBACK_RUNTIMES = LOCAL_RUNTIMES.filter((r) => r.fallbackReach === "host");

// ../packages/local-inference/src/pushStream.ts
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

// ../packages/local-inference/src/ref.ts
var LOCAL_MODEL_PREFIX = "local/";
function formatLocalModelRef(runtime, model) {
  return `${LOCAL_MODEL_PREFIX}${runtime}/${model}`;
}

// ../packages/local-inference/src/bfiLimits.generated.ts
var BFI_CPU_LIMITS = {
  cpuKvBudgetBytes: 536870912,
  cpuWorkingSetBytes: 268435456,
  wasm32MemoryBytes: 4294967296,
  deviceMemoryShareDivisor: 2,
  assumedDeviceMemoryBytes: 2147483648,
  assumedDesktopMemoryBytes: 8589934592
};

// ../packages/local-inference/src/webllmCatalog.generated.ts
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

// ../packages/local-inference/src/catalog.ts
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

// ../packages/local-inference/src/fit.ts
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

// ../packages/local-inference/src/weightBytes.ts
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

// src/execution/adaptive/controller.ts
var import_device2 = require("@seanhogg/builderforce-memory-engine/device");
var import_tokens = require("@seanhogg/builderforce-memory/tokens");

// src/execution/clock.ts
function now() {
  const g = globalThis;
  return g.performance?.now?.() ?? Date.now();
}

// src/execution/adaptive/costModel.ts
var BYTES_PER_ELEM = 2;
var FLOPS_PER_PARAM_PER_TOKEN = 2;
function cpuGflopsPerMs(hw) {
  let g = 1;
  if (hw.wasmSimd) g *= 4;
  g *= 1 + Math.min(hw.cores, 8) * 0.25;
  return g;
}
function gpuGflopsPerMs(_hw) {
  return 40;
}
function effectiveParams(workload) {
  const dense = workload.paramsB * 1e9;
  return dense * (workload.activeFraction ?? 1);
}
function estimateCpuCost(workload, hw) {
  const params = effectiveParams(workload);
  const flops = params * FLOPS_PER_PARAM_PER_TOKEN * (workload.promptTokens + workload.decodeTokens);
  const computeMs = flops / (cpuGflopsPerMs(hw) * 1e9) * 1e3;
  const ramBudget = hw.ramBytes * 0.5;
  const cacheMissMs = workload.residentBytes > ramBudget ? (workload.residentBytes - ramBudget) / 1e6 * 2 : 0;
  const allocMs = Math.min(workload.residentBytes / 1e7, 200);
  return {
    computeMs,
    transferMs: 0,
    syncMs: 0,
    allocMs,
    cacheMissMs,
    totalMs: computeMs + allocMs + cacheMissMs
  };
}
function estimateGpuCost(workload, hw) {
  if (!hw.webgpu) return null;
  const params = effectiveParams(workload);
  const flops = params * FLOPS_PER_PARAM_PER_TOKEN * (workload.promptTokens + workload.decodeTokens);
  const computeMs = flops / (gpuGflopsPerMs(hw) * 1e9) * 1e3;
  const transferMs = workload.residentBytes / 5e9 * 1e3;
  const allocMs = Math.min(workload.residentBytes / 1e7, 200);
  return {
    computeMs,
    transferMs,
    syncMs: 0,
    allocMs,
    cacheMissMs: 0,
    totalMs: computeMs + transferMs + allocMs
  };
}
function estimateSplitCost(workload, hw, gpuFraction, transferSyncPenaltyMs) {
  const gpu = estimateGpuCost(workload, hw);
  if (!gpu) return null;
  const cpu = estimateCpuCost(workload, hw);
  const gpuPart = gpu.computeMs * gpuFraction;
  const cpuPart = cpu.computeMs * (1 - gpuFraction);
  const computeMs = gpuPart + cpuPart;
  const boundaryBytes = workload.residentBytes * 0.02 + BYTES_PER_ELEM * workload.promptTokens * 1024;
  const transferMs = boundaryBytes / 5e9 * 1e3;
  const syncMs = transferSyncPenaltyMs;
  const allocMs = Math.max(cpu.allocMs, gpu.allocMs);
  return {
    computeMs,
    transferMs,
    syncMs,
    allocMs,
    cacheMissMs: cpu.cacheMissMs * (1 - gpuFraction),
    totalMs: computeMs + transferMs + syncMs + allocMs
  };
}

// src/execution/adaptive/planner.ts
function planExecution(req) {
  const { workload, hardware, graph, config } = req;
  const reasoning = [];
  const margin = config.heterogeneityMargin ?? 0.05;
  const syncPenalty = config.transferSyncPenaltyMs ?? 4;
  const cpuOnlyForced = config.cpuOnly === true;
  if (cpuOnlyForced) reasoning.push("cpu-only forced by config");
  const cpu = estimateCpuCost(workload, hardware);
  reasoning.push(`cpu estimate ${cpu.totalMs.toFixed(1)}ms`);
  let best = {
    strategy: "cpu-only",
    backend: pickBackend("cpu-only"),
    reasoning: [...reasoning, "cpu-only selected"],
    estimatedCostMs: cpu.totalMs,
    gpuLayerIds: [],
    cpuLayerIds: graph.layers.map((l) => l.id)
  };
  let bestCost = cpu.totalMs;
  const gpuUsable = !cpuOnlyForced && hardware.webgpu;
  if (!hardware.webgpu) reasoning.push("webgpu unavailable");
  if (gpuUsable) {
    const gpu = estimateGpuCost(workload, hardware);
    if (gpu) {
      reasoning.push(`gpu estimate ${gpu.totalMs.toFixed(1)}ms`);
      if (gpu.totalMs < bestCost * (1 - margin)) {
        best = {
          strategy: "gpu-only",
          backend: pickBackend("gpu-only"),
          reasoning: [...reasoning, `gpu-only beats cpu by ${(bestCost - gpu.totalMs).toFixed(1)}ms`],
          estimatedCostMs: gpu.totalMs,
          gpuLayerIds: graph.layers.map((l) => l.id),
          cpuLayerIds: []
        };
        bestCost = gpu.totalMs;
      }
      const n = graph.layers.length;
      if (n > 0) {
        let cpuPrefix = 0;
        const cpuCumulative = [];
        let gpuPrefix = 0;
        const gpuCumulative = [];
        for (const layer of graph.layers) {
          cpuPrefix += layer.cpuCostMs;
          gpuPrefix += Number.isFinite(layer.gpuCostMs) ? layer.gpuCostMs : layer.cpuCostMs * 4;
          cpuCumulative.push(cpuPrefix);
          gpuCumulative.push(gpuPrefix);
        }
        const totalGpu = gpuPrefix;
        for (let split = 0; split <= n; split++) {
          const cpuPart = cpuCumulative[split - 1] ?? 0;
          const gpuPart = totalGpu - (gpuCumulative[split - 1] ?? 0);
          const gpuFraction = totalGpu > 0 ? gpuPart / totalGpu : 0;
          const est = estimateSplitCost(workload, hardware, gpuFraction, syncPenalty);
          if (!est) continue;
          const graphCompute = cpuPart + gpuPart;
          const analyticCompute = est.computeMs || 1;
          const scaled = est.totalMs - est.computeMs + graphCompute * (est.computeMs / analyticCompute);
          if (scaled < bestCost * (1 - margin)) {
            const strategy = split === 0 ? "gpu-only" : split === n ? "cpu-only" : "layer-split";
            const gpuIds = graph.layers.slice(split).map((l) => l.id);
            const cpuIds = graph.layers.slice(0, split).map((l) => l.id);
            best = {
              strategy,
              backend: pickBackend(strategy),
              reasoning: [
                ...reasoning,
                `layer-split at ${split}/${n} (gpu layers ${gpuIds.length}) saves est. ${(bestCost - scaled).toFixed(1)}ms after ${(est.transferMs + est.syncMs).toFixed(1)}ms transfer+sync`
              ],
              estimatedCostMs: scaled,
              gpuLayerIds: gpuIds,
              cpuLayerIds: cpuIds
            };
            bestCost = scaled;
          }
        }
      }
    }
  }
  if (config.gpuPreferred === true && gpuUsable && best.strategy === "cpu-only") {
    const gpu = estimateGpuCost(workload, hardware);
    if (gpu) {
      best = {
        strategy: "gpu-only",
        backend: pickBackend("gpu-only"),
        reasoning: [...reasoning, "gpu-only preferred by learned config (measured faster than the cpu plan)"],
        estimatedCostMs: gpu.totalMs,
        gpuLayerIds: graph.layers.map((l) => l.id),
        cpuLayerIds: []
      };
    }
  }
  return best;
}
function pickBackend(strategy) {
  return strategy === "cpu-only" ? "cpu" : "webgpu";
}

// src/execution/adaptive/controller.ts
function defaultGraph(workload) {
  const layers = 12;
  const attentionFraction = workload.attentionFraction ?? 0.25;
  const base = (workload.promptTokens + workload.decodeTokens) / layers;
  return {
    layers: Array.from({ length: layers }, (_, i) => {
      const isAttention = i % Math.max(1, Math.round(1 / Math.max(attentionFraction, 0.01))) === 0;
      const cpuCostMs = base * (isAttention ? 1.2 : 1);
      return {
        id: `L${i}`,
        cpuCostMs,
        gpuCostMs: cpuCostMs * 0.3,
        inputBytes: 1024 * workload.promptTokens * 2
      };
    })
  };
}
function probeHardware() {
  return {
    cores: (0, import_device2.probeHardwareConcurrency)() ?? 4,
    wasmSimd: (0, import_device2.detectWasmSimd)(),
    webgpu: (0, import_device2.hasWebGpu)(),
    crossOriginIsolated: (0, import_device2.detectCrossOriginIsolated)(),
    sharedArrayBuffer: (0, import_device2.detectSharedArrayBuffer)(),
    ramBytes: (0, import_device2.probeRamBytes)()
  };
}
function createAdaptiveController(executor, initialConfig = {}) {
  let config = { ...initialConfig };
  const hardware = config.hardwareOverride ?? probeHardware();
  let last;
  let runs = 0;
  let totalOverheadMs = 0;
  let totalBenefitMs = 0;
  const decide = (model, request) => {
    const workload = {
      paramsB: model.paramsB,
      quantization: model.quantization,
      promptTokens: Math.max(1, (0, import_tokens.estimateTokens)(request.prompt)),
      decodeTokens: request.maxTokens ?? 128,
      residentBytes: estimateWeightBytes(model.paramsB, model.quantization, 1.2)
    };
    const facts = request.hardware ? { ...hardware, ...request.hardware } : hardware;
    const planStart = now();
    const plan = planExecution({ workload, hardware: facts, graph: defaultGraph(workload), config });
    const overheadMs = now() - planStart;
    const route = config.allowRemote === true && facts.webgpu === false && workload.paramsB > 13 ? "remote" : "local";
    const decision = { plan, route, hardware: facts, workload };
    if (route === "remote") {
      decision.plan.reasoning.push("remote route: model too large for local memory and remote allowed");
    }
    last = decision;
    config.onDecision?.(decision);
    return { decision, overheadMs };
  };
  const complete = ({ decision, overheadMs }, measured) => {
    const benefitMs = decision.plan.estimatedCostMs - measured.measuredCostMs;
    runs += 1;
    totalOverheadMs += overheadMs;
    totalBenefitMs += benefitMs;
    return {
      decision,
      measuredCostMs: measured.measuredCostMs,
      overheadMs,
      benefitMs,
      ...measured.tokens !== void 0 ? { tokens: measured.tokens } : {}
    };
  };
  return {
    decide,
    complete,
    async execute(model, request) {
      if (!executor) throw new Error("AdaptiveController.execute needs an executor");
      const decided = decide(model, request);
      const execStart = now();
      const stream = executor.generate(
        { id: model.id, paramsB: model.paramsB, quantization: model.quantization },
        { prompt: request.prompt, maxTokens: request.maxTokens ?? 128, signal: request.signal }
      );
      let tokens = 0;
      for await (const event of stream) {
        if (event.token) tokens += 1;
      }
      return complete(decided, { measuredCostMs: now() - execStart, tokens });
    },
    configure(patch) {
      config = { ...config, ...patch };
    },
    config: () => config,
    stats() {
      return { runs, totalOverheadMs, totalBenefitMs, lastDecision: last };
    },
    lastDecision() {
      return last;
    }
  };
}

// src/execution/learning/ledger.ts
function copyDeltas(deltas) {
  if (!deltas) return [];
  return deltas.map((d) => ({ field: d.field, value: d.value }));
}
function createChangeLedger(limit) {
  const cap = Math.max(1, limit);
  const applied = /* @__PURE__ */ new Map();
  const history = [];
  return {
    active: (signature) => applied.get(signature),
    setActive(signature, strategy) {
      applied.set(signature, strategy);
    },
    record(entry) {
      history.push(entry);
      if (history.length > cap) history.splice(0, history.length - cap);
      applied.set(entry.signature, entry.to);
    },
    popLast() {
      const last = history.pop();
      if (last) applied.set(last.signature, last.from);
      return last;
    },
    history: () => history
  };
}

// src/execution/learning/stats.ts
function emptyStat() {
  return { n: 0, mean: 0, m2: 0 };
}
function observeStat(stat, value) {
  stat.n += 1;
  const delta = value - stat.mean;
  stat.mean += delta / stat.n;
  const delta2 = value - stat.mean;
  stat.m2 += delta * delta2;
}
function ucb1(stat, totalN) {
  if (stat.n <= 0) return Number.POSITIVE_INFINITY;
  const reward = 1 / (1 + Math.max(0, stat.mean));
  const bonus = Math.sqrt(2 * Math.log(Math.max(totalN, 1)) / stat.n);
  return reward + bonus;
}

// src/execution/learning/selection.ts
function candidatePool(strategies, incumbent, pressured) {
  if (!strategies.has(incumbent)) return [incumbent];
  const ids = [...strategies.keys()];
  const filtered = pressured ? ids.filter((id) => !strategies.get(id)?.pressureSensitive) : ids;
  return filtered.length === 0 ? [incumbent] : filtered;
}
function exploit(row, incumbent, pool, minSamples) {
  let best = null;
  let bestMean = Number.POSITIVE_INFINITY;
  for (const id of pool) {
    const stat = row?.get(id);
    if (!stat || stat.n < minSamples) continue;
    if (stat.mean < bestMean) {
      bestMean = stat.mean;
      best = id;
    }
  }
  if (!best) {
    return {
      strategy: incumbent,
      reason: `staying with ${incumbent}: no registered strategy has ${minSamples} samples yet`
    };
  }
  const inc = row?.get(incumbent);
  const incText = inc && inc.n > 0 ? `${inc.mean.toFixed(1)}ms (n=${inc.n})` : "no samples";
  if (best === incumbent) {
    return {
      strategy: incumbent,
      reason: `${incumbent} has the lowest mean cost (${bestMean.toFixed(1)}ms) among strategies with \u2265${minSamples} samples`
    };
  }
  return {
    strategy: best,
    reason: `${best} mean ${bestMean.toFixed(1)}ms beats incumbent ${incumbent} (${incText}) after \u2265${minSamples} samples`
  };
}
function explore(pool, incumbent, rng) {
  const others = pool.filter((id) => id !== incumbent);
  if (others.length === 0) return incumbent;
  const idx = Math.min(others.length - 1, Math.floor(rng() * others.length));
  return others[idx] ?? incumbent;
}
function banditPick(row, incumbent, pool) {
  const totalN = row ? [...row.values()].reduce((sum, s) => sum + s.n, 0) : 0;
  if (totalN <= 0) {
    return {
      strategy: incumbent,
      reason: "contextual bandit held: no baseline observations yet \u2014 staying with incumbent"
    };
  }
  const unsampled = pool.filter((id) => (row?.get(id)?.n ?? 0) === 0);
  const next = unsampled.find((id) => id !== incumbent);
  if (next) {
    return {
      strategy: next,
      reason: `UCB1 exploring unsampled prevalidated strategy ${next} (baseline n=${totalN})`
    };
  }
  let best = incumbent;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const id of pool) {
    const score = ucb1(row?.get(id) ?? emptyStat(), totalN);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return {
    strategy: best,
    reason: `UCB1 selected ${best} (score ${Number.isFinite(bestScore) ? bestScore.toFixed(4) : "inf"}) over ${pool.length} prevalidated strategies`
  };
}
function revertCheck(input) {
  const { row, candidate, baseline, minSamples, underperformRatio } = input;
  if (candidate === baseline) return void 0;
  const cur = row?.get(candidate);
  const prev = row?.get(baseline);
  if (!cur || !prev || cur.n < minSamples || prev.n < minSamples) return void 0;
  if (!(cur.mean > prev.mean * underperformRatio)) return void 0;
  return `auto-revert: ${candidate} mean ${cur.mean.toFixed(1)}ms exceeds incumbent ${baseline} mean ${prev.mean.toFixed(1)}ms by more than ${Math.round((underperformRatio - 1) * 100)}%`;
}

// src/execution/learning/fingerprint.ts
function bucket(value, edges) {
  let lower = 0;
  for (const edge of edges) {
    if (value < edge) return `${lower}-${edge}`;
    lower = edge;
  }
  const last = edges[edges.length - 1] ?? 0;
  return `${last}+`;
}
function fingerprintWorkload(input) {
  const params = bucket(input.paramsB ?? 0, [1, 3, 8]);
  const prompt = bucket(input.promptTokens ?? 0, [128, 512, 2048]);
  const decode = bucket(input.decodeTokens ?? 0, [64, 256, 1024]);
  const quant = input.quantization && input.quantization.length > 0 ? input.quantization : "unknown";
  return `p${params}|q:${quant}|prompt:${prompt}|decode:${decode}`;
}
function observationFromExecution(outcome, correct = true) {
  const workload = outcome.decision.workload;
  return {
    signature: fingerprintWorkload({
      paramsB: workload.paramsB,
      quantization: workload.quantization,
      promptTokens: workload.promptTokens,
      decodeTokens: workload.decodeTokens
    }),
    strategy: outcome.decision.plan.strategy,
    costMs: outcome.measuredCostMs,
    overheadMs: outcome.overheadMs,
    benefitMs: outcome.benefitMs,
    correct
  };
}

// src/execution/learning/learner.ts
var DEFAULT_EPSILON = 0.1;
var DEFAULT_MIN_SAMPLES = 3;
var DEFAULT_UNDERPERFORM_RATIO = 1.15;
var DEFAULT_HISTORY_LIMIT = 256;
function createLearner(config = {}) {
  const strategies = /* @__PURE__ */ new Map();
  const table = /* @__PURE__ */ new Map();
  const incumbentOf = /* @__PURE__ */ new Map();
  const ledger = createChangeLedger(config.historyLimit ?? DEFAULT_HISTORY_LIMIT);
  const rng = config.rng ?? Math.random;
  const now2 = config.now ?? now;
  const clock = config.clock ?? (() => Date.now());
  const epsilon = config.epsilon ?? DEFAULT_EPSILON;
  const minSamples = config.minSamples ?? DEFAULT_MIN_SAMPLES;
  const underperformRatio = config.underperformRatio ?? DEFAULT_UNDERPERFORM_RATIO;
  const bandit = config.contextualBandit ?? false;
  let disabled = config.disabled ?? false;
  let observations = 0;
  let ignored = 0;
  let decisions = 0;
  let lastOverheadMs = 0;
  let totalOverheadMs = 0;
  let lastRevertReason = "";
  let recStart = 0;
  function statFor(signature, strategy) {
    let row = table.get(signature);
    if (!row) {
      row = /* @__PURE__ */ new Map();
      table.set(signature, row);
    }
    let stat = row.get(strategy);
    if (!stat) {
      stat = emptyStat();
      row.set(strategy, stat);
    }
    return stat;
  }
  function underPressure() {
    if (config.pressure?.()) return true;
    return config.thermal?.() === "hot";
  }
  function finish(rec) {
    const overheadMs = Math.max(0, now2() - recStart);
    lastOverheadMs = overheadMs;
    totalOverheadMs += overheadMs;
    decisions += 1;
    return { ...rec, overheadMs };
  }
  function revertReason(signature, candidate, baseline) {
    return revertCheck({ row: table.get(signature), candidate, baseline, minSamples, underperformRatio });
  }
  function maybeAutoRevert(signature) {
    const current = ledger.active(signature);
    const previous = incumbentOf.get(signature);
    if (!current || !previous) return false;
    const reason = revertReason(signature, current, previous);
    if (!reason) return false;
    ledger.record({
      signature,
      from: current,
      to: previous,
      reason,
      deltas: copyDeltas(strategies.get(previous)?.deltas),
      overheadMs: 0,
      at: clock(),
      auto: true
    });
    lastRevertReason = reason;
    return true;
  }
  function selectStrategy(signature, incumbent, pool) {
    const row = table.get(signature);
    if (bandit) return banditPick(row, incumbent, pool);
    if (rng() < epsilon) {
      const explored = explore(pool, incumbent, rng);
      return {
        strategy: explored,
        reason: explored === incumbent ? `epsilon-greedy explored but no alternative to ${incumbent} is available` : `epsilon-greedy exploring prevalidated strategy ${explored} (\u03B5=${epsilon})`
      };
    }
    return exploit(row, incumbent, pool, minSamples);
  }
  function applyPressure(picked, incumbent, pool) {
    if (strategies.get(picked.strategy)?.pressureSensitive) {
      return {
        strategy: incumbent,
        reason: `pressure/thermal hot \u2014 not recommending pressure-sensitive ${picked.strategy}; staying with ${incumbent}`
      };
    }
    if (picked.strategy !== incumbent) {
      return { ...picked, reason: `${picked.reason}; pressure/thermal excluded pressure-sensitive strategies` };
    }
    if (pool.every((id) => id === incumbent || !strategies.get(id)?.pressureSensitive) && !picked.reason.includes("pressure")) {
      return { ...picked, reason: `${picked.reason}; pressure/thermal hot, pressure-sensitive strategies excluded` };
    }
    return picked;
  }
  function recommendBody(signature, incumbent) {
    if (!incumbentOf.has(signature)) incumbentOf.set(signature, incumbent);
    const passThrough = (reason) => finish({ signature, strategy: incumbent, from: incumbent, reason, deltas: [], autoReverted: false });
    if (disabled) return passThrough("learning disabled \u2014 pass-through");
    if (!strategies.has(incumbent)) {
      return passThrough(`refusing to switch: incumbent ${incumbent} is not a registered prevalidated strategy`);
    }
    const reverted = maybeAutoRevert(signature);
    const active = ledger.active(signature);
    if (reverted && active) {
      return finish({
        signature,
        strategy: active,
        from: incumbent,
        reason: lastRevertReason,
        deltas: copyDeltas(strategies.get(active)?.deltas),
        autoReverted: true
      });
    }
    const pressured = underPressure();
    const pool = candidatePool(strategies, incumbent, pressured);
    let picked = selectStrategy(signature, incumbent, pool);
    if (pressured) picked = applyPressure(picked, incumbent, pool);
    const baseId = incumbentOf.get(signature) ?? incumbent;
    const revert = revertReason(signature, picked.strategy, baseId);
    if (revert) {
      picked = { strategy: baseId, reason: revert };
      lastRevertReason = revert;
    }
    return finish({
      signature,
      strategy: picked.strategy,
      from: incumbent,
      reason: picked.reason,
      deltas: picked.strategy === incumbent ? [] : copyDeltas(strategies.get(picked.strategy)?.deltas),
      autoReverted: revert !== void 0
    });
  }
  const learner = {
    register(strategy) {
      if (strategy.validated !== true || !strategy.id) {
        throw new Error(`refusing unvalidated strategy: ${strategy.id || "(missing id)"}`);
      }
      strategies.set(strategy.id, {
        id: strategy.id,
        validated: true,
        deltas: copyDeltas(strategy.deltas),
        pressureSensitive: strategy.pressureSensitive ?? false
      });
    },
    observe(observation) {
      if (!strategies.has(observation.strategy)) {
        throw new Error(`refusing observation for unregistered strategy: ${observation.strategy}`);
      }
      if (observation.correct === false) {
        ignored += 1;
        return { accepted: false, reason: "ignored: correctness flag false \u2014 learning will not train on a run that changed correctness" };
      }
      if (!Number.isFinite(observation.costMs) || observation.costMs < 0) {
        ignored += 1;
        return { accepted: false, reason: "ignored: costMs must be a finite non-negative number" };
      }
      observeStat(statFor(observation.signature, observation.strategy), observation.costMs);
      observations += 1;
      maybeAutoRevert(observation.signature);
      return { accepted: true, reason: "recorded" };
    },
    recommend(signature, incumbent) {
      recStart = now2();
      return recommendBody(signature, incumbent);
    },
    apply(recommendation) {
      if (disabled) return null;
      if (!incumbentOf.has(recommendation.signature)) {
        incumbentOf.set(recommendation.signature, recommendation.from);
      }
      if (recommendation.strategy === recommendation.from && !recommendation.autoReverted) {
        ledger.setActive(recommendation.signature, recommendation.strategy);
        return null;
      }
      const entry = {
        signature: recommendation.signature,
        from: recommendation.from,
        to: recommendation.strategy,
        reason: recommendation.reason,
        deltas: copyDeltas(recommendation.deltas),
        overheadMs: recommendation.overheadMs,
        at: clock(),
        auto: recommendation.autoReverted
      };
      ledger.record(entry);
      return entry;
    },
    rollback() {
      const last = ledger.popLast();
      if (!last) return null;
      return {
        signature: last.signature,
        from: last.to,
        to: last.from,
        reason: `rollback: ${last.reason}`,
        deltas: copyDeltas(strategies.get(last.from)?.deltas),
        overheadMs: 0,
        at: clock(),
        auto: false
      };
    },
    history() {
      return ledger.history();
    },
    active(signature) {
      return ledger.active(signature);
    },
    overheadMs() {
      return lastOverheadMs;
    },
    stats() {
      return {
        decisions,
        observations,
        ignored,
        lastOverheadMs,
        totalOverheadMs,
        disabled,
        meanOverheadMs: decisions === 0 ? 0 : totalOverheadMs / decisions
      };
    },
    disable() {
      disabled = true;
    },
    enable() {
      disabled = false;
    },
    get disabled() {
      return disabled;
    }
  };
  return learner;
}

// src/execution/adaptive/tuning.ts
var DEVICE_STRATEGIES = [
  {
    id: "cpu-only",
    validated: true,
    deltas: [
      { field: "cpuOnly", value: true },
      { field: "gpuPreferred", value: false }
    ]
  },
  {
    id: "gpu-only",
    validated: true,
    deltas: [
      { field: "cpuOnly", value: false },
      { field: "gpuPreferred", value: true }
    ]
  }
];
var deviceStrategyOf = (outcome) => outcome.decision.plan.backend === "cpu" ? "cpu-only" : "gpu-only";
function configPatchFromDeltas(deltas) {
  const patch = {};
  for (const { field, value } of deltas) {
    if ((field === "cpuOnly" || field === "gpuPreferred") && typeof value === "boolean") patch[field] = value;
    else if ((field === "heterogeneityMargin" || field === "transferSyncPenaltyMs") && typeof value === "number") patch[field] = value;
  }
  return patch;
}
function createControllerTuning(controller, options = {}) {
  const learner = createLearner(options.learner);
  for (const strategy of DEVICE_STRATEGIES) learner.register(strategy);
  return {
    learner,
    record(outcome) {
      const tokens = outcome.tokens ?? 0;
      if (tokens <= 0 || !Number.isFinite(outcome.measuredCostMs)) return void 0;
      const used = deviceStrategyOf(outcome);
      const observation = { ...observationFromExecution(outcome), strategy: used, costMs: outcome.measuredCostMs / tokens };
      learner.observe(observation);
      const recommendation = learner.recommend(observation.signature, used);
      if (recommendation.strategy === used) return void 0;
      if (!learner.apply(recommendation)) return void 0;
      controller.configure(configPatchFromDeltas(recommendation.deltas));
      options.onApplied?.(recommendation);
      return recommendation;
    }
  };
}

// src/pageEngines/bfiSupport.ts
var import_device3 = require("@seanhogg/builderforce-memory-engine/device");
var BFI_UNSUPPORTED = { supported: false, reason: "bfi_unavailable", f16: false, maxBufferBytes: 0 };
async function anyBfiModelDownloaded(store) {
  const states = await Promise.all(
    localCatalogFor("bfi").map(
      (row) => store.status(row.ref).catch((e) => {
        reportPageEngineFailure("bfi", "cache_lookup", e);
        return "absent";
      })
    )
  );
  return states.includes("ready");
}
function restrictBackends(s, backends) {
  const gpu = backends.includes("webgpu");
  const out = gpu ? { ...s } : { ...s, supported: false, reason: "webgpu_not_used_here" };
  const { cpu, webgpu } = s.backends ?? {};
  out.backends = {
    ...webgpu ? { webgpu: gpu ? webgpu : { ...webgpu, supported: false, reason: "webgpu_not_used_here" } } : {},
    ...cpu && backends.includes("cpu") ? { cpu } : {}
  };
  return out;
}
async function bfiSupportWithoutWasm(deviceMemoryBytes = (0, import_device3.probeDeviceMemoryBytes)()) {
  const simd = (0, import_device3.detectWasmSimd)();
  const gpu = await webGpuSupport();
  const webgpu = simd ? gpu : { ...gpu, supported: false, reason: "wasm_simd_unavailable" };
  return {
    ...webgpu,
    backends: {
      webgpu: {
        supported: webgpu.supported,
        ...webgpu.reason ? { reason: webgpu.reason } : {},
        maxBufferBytes: webgpu.maxBufferBytes,
        maxStorageBufferBindingSizeBytes: webgpu.maxStorageBufferBindingSizeBytes ?? 0,
        f16: webgpu.f16
      },
      cpu: {
        supported: simd,
        simd,
        threads: 1,
        kvBudgetBytes: BFI_CPU_LIMITS.cpuKvBudgetBytes,
        maxMemoryBytes: cpuMemoryCeiling(deviceMemoryBytes),
        ...deviceMemoryBytes ? { deviceMemoryBytes } : {}
      }
    }
  };
}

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

// src/execution/kvcache/compatibility.ts
var SEP = "";
function encodeCompatibilityKey(parts) {
  const key = [
    parts.modelId,
    parts.weightsHash,
    parts.tokenizerId,
    parts.positionalConfig,
    parts.attentionConfig
  ].join(SEP);
  return { ...parts, key };
}

// src/execution/kvcache/paged.ts
function kvBytesPerToken(layers, kvDim, elementBytes = 1) {
  return layers * kvDim * 2 * elementBytes;
}

// src/execution/kvcache/quant.ts
function planQuantization(input) {
  const native = input.native;
  const target = input.preconvertTo ?? "q4";
  const justified = input.preconvert && bytesPerParam(target) < bytesPerParam(native) && backendSupports(input.backend, target);
  if (!justified) {
    return {
      native,
      runtime: native,
      converted: false,
      conversionCost: 0,
      bytesPerParam: bytesPerParam(native)
    };
  }
  return {
    native,
    runtime: target,
    converted: true,
    conversionCost: bytesPerParam(native) - bytesPerParam(target),
    bytesPerParam: bytesPerParam(target)
  };
}
function backendSupports(backend, q) {
  if (backend === "webllm") return q === "fp16" || q === "q4";
  if (backend === "wllama") return q !== "fp16";
  return true;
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
  const message2 = errorMessage(e);
  const code = /^([a-z_]+):/.exec(message2)?.[1];
  return code && BFI_STATUS[code] ? new PageEngineError(BFI_STATUS[code], code, message2) : e;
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

// src/pageEngines/catalogProbe.ts
async function catalogProbe(runtime, baseUrl, support, isReady, contextOf = (row) => row.contextTokens) {
  const fitting = localCatalogFor(runtime).flatMap((row) => {
    const fit = localModelFit(row, support);
    return fit.fits ? [{ row, backend: fit.backend }] : [];
  });
  const ready = await Promise.all(
    fitting.map(
      ({ row }) => isReady(row).catch((e) => {
        reportPageEngineFailure(runtime, "cache_lookup", e);
        return false;
      })
    )
  );
  const rows = fitting.filter((_, i) => ready[i]);
  if (rows.length === 0) return null;
  return {
    provider: runtime,
    endpoint: { baseUrl },
    reachable: true,
    models: rows.map(({ row, backend }) => ({
      ref: formatLocalModelRef(runtime, row.model),
      provider: runtime,
      model: row.model,
      label: row.label,
      tools: row.tools,
      contextTokens: contextOf(row, backend)
    }))
  };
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

// src/pageEngines/remote/protocol.ts
var PAGE_ENGINE_REQUEST_TYPES = ["pageEngine.probe", "pageEngine.chat", "pageEngine.abort"];
var PAGE_ENGINE_HEARTBEAT_MS = 3e4;
var has = (types, message2, idRequired) => {
  if (!message2 || typeof message2 !== "object") return false;
  const { type, id } = message2;
  return typeof type === "string" && types.includes(type) && (!idRequired || typeof id === "string");
};
function isPageEngineRequest(message2) {
  return has(PAGE_ENGINE_REQUEST_TYPES, message2, true);
}

// src/pageEngines/remote/serve.ts
var message = (e) => e instanceof Error ? e.message : String(e);
function servePageEngines(engines, io) {
  const running = /* @__PURE__ */ new Map();
  const engineFor = (runtime) => engines().find((engine) => engine.runtime === runtime);
  async function chat(request) {
    const { id, runtime } = request;
    const engine = engineFor(runtime);
    if (!engine) {
      io.reply("pageEngine.error", { id, status: 503, code: `${runtime}_unavailable`, message: `${runtime} is not available here` });
      return;
    }
    const controller = new AbortController();
    running.set(id, controller);
    const heartbeat = setInterval(() => io.reply("pageEngine.alive", { id }), PAGE_ENGINE_HEARTBEAT_MS);
    try {
      const chunks = await engine.chatCompletions(request.body, controller.signal);
      for await (const chunk of chunks) {
        if (controller.signal.aborted) break;
        io.reply("pageEngine.chunk", { id, chunk });
      }
      if (!controller.signal.aborted) io.reply("pageEngine.end", { id });
    } catch (e) {
      if (controller.signal.aborted) return;
      const status = e instanceof PageEngineError ? e.status : 500;
      const code = e instanceof PageEngineError ? e.code : `${runtime}_engine_failed`;
      io.reply("pageEngine.error", { id, status, code, message: message(e) });
    } finally {
      clearInterval(heartbeat);
      running.delete(id);
    }
  }
  return io.listen((request) => {
    switch (request.type) {
      case "pageEngine.probe": {
        const engine = engineFor(request.runtime);
        const asked = engine ? engine.probe(request.fresh ? { fresh: true } : void 0) : Promise.resolve(null);
        void asked.catch((e) => {
          reportPageEngineFailure(request.runtime, "probe", e);
          return null;
        }).then((probe) => io.reply("pageEngine.probed", { id: request.id, probe }));
        return;
      }
      case "pageEngine.chat":
        void chat(request);
        return;
      case "pageEngine.abort":
        running.get(request.id)?.abort();
        return;
    }
  });
}

// src/pageEngines/remote/engineWorker.ts
var ENGINE_WORKER_IDLE_MS = 5 * 6e4;
var ENGINE_WORKER_INVALIDATE = "engineWorker.invalidate";
var ENGINE_WORKER_FATAL = "engineWorker.fatal";
var ENGINE_WORKER_CRASH_WINDOW_MS = 10 * 6e4;
function serveEngineWorker(endpoint, engines, onOther = () => void 0, options = {}) {
  servePageEngines(engines, {
    reply: (type, payload) => endpoint.post({ type, ...payload }),
    listen: (onRequest) => endpoint.listen((message2) => {
      if (isPageEngineRequest(message2)) onRequest(message2);
    })
  });
  endpoint.listen((message2) => {
    if (isPageEngineRequest(message2)) return;
    if (message2?.type === ENGINE_WORKER_INVALIDATE) {
      for (const engine of engines()) engine.invalidate();
      return;
    }
    onOther(message2);
  });
  let reported = false;
  const fatal = (error) => {
    if (reported) return;
    reported = true;
    options.onFatal?.();
    endpoint.post({ type: ENGINE_WORKER_FATAL, message: error instanceof Error ? error.message : String(error) });
  };
  endpoint.onUncaught?.((error) => {
    if (!isWasmTrap(error)) return false;
    fatal(error);
    return true;
  });
  return { fatal };
}
function isWasmTrap(e) {
  const RuntimeError = globalThis.WebAssembly?.RuntimeError;
  return RuntimeError !== void 0 && e instanceof RuntimeError || e instanceof Error && e.name === "RuntimeError";
}

// src/pageEngines/bfiEngine.ts
function createBfiEngine(options) {
  const backends = options.backends ?? ["webgpu", "cpu"];
  const advisor = options.advisor ?? createBfiBackendAdvisor();
  let module2;
  let poisoned = false;
  const crashes = /* @__PURE__ */ new Set();
  const bfi = () => {
    if (!module2) {
      poisoned = false;
      const loading = options.loadBfi();
      module2 = loading;
      loading.catch(() => {
        if (module2 === loading) module2 = void 0;
      });
    }
    return module2;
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
    module2 = void 0;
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

// ../packages/local-inference/src/modelStore/idbModelStore.ts
var import_idb = require("@seanhogg/builderforce-memory/idb");

// ../packages/local-inference/src/modelStore/contentAddressedCache.ts
var import_retrieval = require("@seanhogg/builderforce-memory/retrieval");
var ADDRESS = "x-builderforce-model-content";
var PREFIX = "https://weights.builderforce.invalid/";
var localWrites = /* @__PURE__ */ new Map();
async function mutate(name, operation) {
  if (globalThis.navigator?.locks) return navigator.locks.request(name, operation);
  if ("location" in globalThis) throw new Error("model_cache_lock_unavailable");
  const predecessor = localWrites.get(name) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  localWrites.set(name, gate);
  try {
    await predecessor;
    return await operation();
  } finally {
    release();
    if (localWrites.get(name) === gate) localWrites.delete(name);
  }
}
function contentAddressedCache(storage, bucket2) {
  const blobsName = bucket2 + "-sha256";
  async function collect(aliases, blobs) {
    const used = /* @__PURE__ */ new Set();
    for (const key of await aliases.keys()) {
      const address = (await aliases.match(key.url))?.headers.get(ADDRESS);
      if (address) used.add(address);
    }
    for (const key of await blobs.keys()) {
      if (!used.has(key.url)) await blobs.delete(key.url);
    }
  }
  return {
    async match(key) {
      const caches = storage();
      if (!await caches.has(bucket2)) return void 0;
      const aliases = await caches.open(bucket2);
      for (; ; ) {
        const alias = await aliases.match(key);
        const address = alias?.headers.get(ADDRESS);
        if (!address) return alias;
        const blob = await (await caches.open(blobsName)).match(address);
        if (blob) return new Response(blob.body, { headers: alias.headers });
        if ((await aliases.match(key))?.headers.get(ADDRESS) === address) return void 0;
      }
    },
    put(key, body, headers) {
      return mutate(blobsName, async () => {
        const caches = storage();
        const aliases = await caches.open(bucket2);
        const blobs = await caches.open(blobsName);
        await collect(aliases, blobs);
        const stage = PREFIX + "stage/" + crypto.randomUUID();
        const hash = new import_retrieval.Sha256();
        try {
          const hashed = body.pipeThrough(new TransformStream({
            transform(chunk, controller) {
              hash.update(chunk);
              controller.enqueue(chunk);
            }
          }));
          await blobs.put(stage, new Response(hashed));
          const digest = hash.hex();
          const address = PREFIX + "sha256/" + digest;
          if (!await blobs.match(address)) {
            const staged = await blobs.match(stage);
            if (!staged) throw new Error("model_stage_evicted");
            await blobs.put(address, staged);
          }
          await aliases.put(key, new Response(null, { headers: { ...headers, [ADDRESS]: address } }));
        } finally {
          await collect(aliases, blobs);
        }
      });
    },
    delete(key) {
      return mutate(blobsName, async () => {
        const caches = storage();
        if (!await caches.has(bucket2)) return;
        const aliases = await caches.open(bucket2);
        await aliases.delete(key);
        if (await caches.has(blobsName)) await collect(aliases, await caches.open(blobsName));
      });
    }
  };
}

// ../packages/local-inference/src/modelStore/cacheStorageModelStore.ts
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
  const bucket2 = options.bucket ?? LOCAL_MODEL_CACHE;
  const storage = () => {
    const caches = options.caches ?? globalThis.caches;
    if (!caches) throw new Error("cache_storage_unavailable");
    return caches;
  };
  const content = contentAddressedCache(storage, bucket2);
  const entry = content.match;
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
      await content.put(key, new Response(input.bytes.slice(0)).body, headersFor(input));
    },
    async putStream(key, body, meta = {}) {
      await content.put(key, body, headersFor(meta));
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
    delete: content.delete,
    async keys() {
      const caches = storage();
      if (!await caches.has(bucket2)) return [];
      return (await (await caches.open(bucket2)).keys()).map((request) => request.url);
    }
  };
}

// ../packages/local-inference/src/modelStore/download.ts
async function requestPersistentStorage(onFailure) {
  await globalThis.navigator?.storage?.persist?.().catch((e) => onFailure?.("persist", e));
}
async function downloadModel(store, key, source, options = {}) {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  await requestPersistentStorage(options.onFailure);
  const res = await fetchImpl(source.url, { credentials: "omit", ...options.signal ? { signal: options.signal } : {} });
  if (!res.ok || !res.body) throw new Error(`download_failed: HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || source.bytes;
  let loaded2 = 0;
  const counted = res.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        loaded2 += chunk.byteLength;
        if (loaded2 > total) throw new Error(`download_incomplete: ${loaded2} of ${total} bytes`);
        options.onProgress?.(Math.min(1, loaded2 / total));
        controller.enqueue(chunk);
      },
      flush() {
        if (loaded2 !== total) throw new Error(`download_incomplete: ${loaded2} of ${total} bytes`);
      }
    })
  );
  await store.putStream(key, counted, { size: total });
}

// ../packages/local-inference/src/modelStore/hfModelStore.ts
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

// src/pageEngines/hfModelStore.ts
function createHfModelStore2(options = {}) {
  return createHfModelStore({
    ...options,
    onFailure: (stage, error) => reportPageEngineFailure("bfi", stage, error)
  });
}

// src/pageEngines/bfiWorkerEngine.ts
var bfiWorkerFrame = (data) => data && typeof data === "object" && typeof data.type === "string" && data.type.startsWith("bfi.") ? data : void 0;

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
  const post = (message2) => scope.postMessage(message2);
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
    (message2) => {
      const f = bfiWorkerFrame(message2);
      if (f?.type === "bfi.init") {
        if (engine) return;
        init = f;
        engine = createBfiEngine({
          loadBfi: load,
          store: f.relayStore ? relay.store : options.store ?? createHfModelStore2(),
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
  constructor(message2) {
    super(`bfi_threads_failed: ${message2}`);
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
    const module2 = await importer();
    await module2.default({ module_or_path: wasmUrl });
    return { BfiEngine: module2.BfiEngine };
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
    const module2 = await (options.importThreads ?? importByUrl)(threads.moduleUrl);
    await module2.default({ module_or_path: threads.wasmUrl });
    const pool = module2.initThreads?.(Math.max(1, options.threadCount ?? (0, import_device4.probeHardwareConcurrency)() ?? 1));
    if (pool) await (0, import_device4.withTimeout)(pool, options.threadsTimeoutMs ?? BFI_THREADS_START_TIMEOUT_MS, "initThreads");
    return { BfiEngine: module2.BfiEngine };
  } catch (e) {
    throw new BfiThreadsError(e instanceof Error ? e.message : String(e));
  }
}
function forgetBfiWeb() {
  loaded = void 0;
  loadedFrom = void 0;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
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
});
//# sourceMappingURL=bfi.cjs.map