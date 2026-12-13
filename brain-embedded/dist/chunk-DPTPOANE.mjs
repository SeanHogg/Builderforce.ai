import {
  PageEngineError,
  abortReason,
  errorMessage,
  reportPageEngineFailure
} from "./chunk-DQNLWD4K.mjs";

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

// ../packages/local-inference/src/ref.ts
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

// ../packages/local-inference/src/catalogPicker.ts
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

// ../packages/local-inference/src/endpoint.ts
function normalizeLocalBaseUrl(raw) {
  return raw.trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
}
function localChatCompletionsUrl(baseUrl) {
  return `${normalizeLocalBaseUrl(baseUrl)}/v1/chat/completions`;
}
var GATEWAY_COMPLETIONS_PATH = "/llm/v1/chat/completions";
var LOCAL_COMPLETIONS_PATH = "/v1/chat/completions";
function rewriteToLocalUrl(url) {
  return url.endsWith(GATEWAY_COMPLETIONS_PATH) ? `${url.slice(0, -GATEWAY_COMPLETIONS_PATH.length)}${LOCAL_COMPLETIONS_PATH}` : url;
}
async function fetchLocal(endpoint, fetchImpl, url, init) {
  const request = { ...init, redirect: "error" };
  const credential = endpoint.credential;
  if (!credential) return fetchImpl(url, request);
  const send = (token2) => fetchImpl(url, { ...request, headers: withBearer(init.headers, token2) });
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

// ../packages/local-inference/src/probe.ts
function isServableLocalModel(m) {
  return m.state === void 0 || m.state === "ready";
}
function localModelLabel(row, runtimeId) {
  const runtime = localRuntime(runtimeId);
  return runtime.labelFromProbe && row?.label || runtime.label;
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

// ../packages/local-inference/src/plan.ts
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

// ../packages/local-inference/src/failover.ts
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

// src/pageEngines/remote/protocol.ts
var PAGE_ENGINE_REQUEST_TYPES = ["pageEngine.probe", "pageEngine.chat", "pageEngine.abort"];
var PAGE_ENGINE_REPLY_TYPES = ["pageEngine.probed", "pageEngine.chunk", "pageEngine.end", "pageEngine.error", "pageEngine.alive"];
var PAGE_ENGINE_HEARTBEAT_MS = 3e4;
var has = (types, message2, idRequired) => {
  if (!message2 || typeof message2 !== "object") return false;
  const { type, id } = message2;
  return typeof type === "string" && types.includes(type) && (!idRequired || typeof id === "string");
};
function isPageEngineReply(message2) {
  return has(PAGE_ENGINE_REPLY_TYPES, message2, true);
}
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

// src/pageEngines/remote/client.ts
var PAGE_ENGINE_CHAT_IDLE_MS = 12e4;
var PAGE_ENGINE_DETACHED = "page_engine_detached";
var ChunkQueue = class {
  items = [];
  finished = false;
  failure;
  waiter;
  get settled() {
    return this.finished || this.failure !== void 0;
  }
  push(chunk) {
    if (this.settled) return;
    if (this.waiter) {
      const { resolve } = this.waiter;
      this.waiter = void 0;
      resolve({ done: false, value: chunk });
    } else this.items.push(chunk);
  }
  end() {
    if (this.settled) return;
    this.finished = true;
    if (this.waiter && this.items.length === 0) {
      const { resolve } = this.waiter;
      this.waiter = void 0;
      resolve({ done: true, value: void 0 });
    }
  }
  fail(error) {
    if (this.settled) return;
    this.failure = { error };
    if (this.waiter) {
      const { reject } = this.waiter;
      this.waiter = void 0;
      reject(error);
    }
  }
  next() {
    const item = this.items.shift();
    if (item) return Promise.resolve({ done: false, value: item });
    if (this.failure) return Promise.reject(this.failure.error);
    if (this.finished) return Promise.resolve({ done: true, value: void 0 });
    return new Promise((resolve, reject) => {
      this.waiter = { resolve, reject };
    });
  }
};
var LATE_PROBES_KEPT = 64;
function createPageEngineClient(options) {
  let seq = 0;
  const newId = options.newId ?? (() => `pe${++seq}`);
  const chatIdleMs = options.chatIdleMs ?? PAGE_ENGINE_CHAT_IDLE_MS;
  const pending = /* @__PURE__ */ new Map();
  const late = /* @__PURE__ */ new Map();
  let clock = 0;
  const heardAt = /* @__PURE__ */ new Map();
  const heard = (port) => {
    heardAt.set(port, ++clock);
    options.onHeard?.(port);
  };
  const detached = (message2) => new PageEngineError(503, PAGE_ENGINE_DETACHED, `${PAGE_ENGINE_DETACHED}: ${message2}`);
  return {
    engine(runtime, baseUrl, portFor, proxy = {}) {
      const probeTimeoutMs = proxy.probeTimeoutMs ?? options.probeTimeoutMs;
      return {
        runtime,
        baseUrl,
        // The far side's engines memoize their own probes; asking across the port per
        // turn is one message, and a fresh one when the picker asks.
        probe(probeOptions = {}) {
          const port = portFor();
          if (!port) return Promise.resolve(null);
          const id = newId();
          const sentAt = clock;
          return new Promise((resolve) => {
            const timer = setTimeout(() => {
              settle(null);
              late.set(id, port);
              if (late.size > LATE_PROBES_KEPT) late.delete(late.keys().next().value);
              if ((heardAt.get(port) ?? -1) <= sentAt) options.onProbeTimeout?.(port);
            }, probeTimeoutMs);
            function settle(probe) {
              clearTimeout(timer);
              pending.delete(id);
              resolve(probe);
            }
            pending.set(id, { kind: "probe", port, settle });
            port.post({ type: "pageEngine.probe", id, runtime, ...probeOptions.fresh ? { fresh: true } : {} });
          });
        },
        invalidate() {
        },
        async chatCompletions(body, signal) {
          if (signal?.aborted) throw abortReason(signal);
          const port = portFor();
          if (!port) throw new PageEngineError(503, `${runtime}_unavailable`, options.unavailableMessage ?? `${runtime} is not available here.`);
          const id = newId();
          const queue = new ChunkQueue();
          let idle;
          const disarm = () => {
            if (idle) clearTimeout(idle);
            idle = void 0;
          };
          const stop = (reason) => {
            disarm();
            if (!pending.has(id)) return;
            pending.delete(id);
            port.post({ type: "pageEngine.abort", id });
            queue.fail(reason);
          };
          const arm = () => {
            disarm();
            if (chatIdleMs > 0 && Number.isFinite(chatIdleMs)) {
              idle = setTimeout(() => stop(detached(`no reply from the engine for ${Math.round(chatIdleMs / 1e3)} s`)), chatIdleMs);
            }
          };
          pending.set(id, { kind: "chat", port, queue, arm, disarm });
          arm();
          signal?.addEventListener("abort", () => stop(abortReason(signal)), { once: true });
          port.post({ type: "pageEngine.chat", id, runtime, body });
          return {
            [Symbol.asyncIterator]: () => ({
              next: () => queue.next(),
              // The consumer let go early (a cancelled body): stop the far engine.
              return: async () => {
                stop(new DOMException("Aborted", "AbortError"));
                return { done: true, value: void 0 };
              }
            })
          };
        }
      };
    },
    receive(message2) {
      if (!isPageEngineReply(message2)) return false;
      const entry = pending.get(message2.id);
      if (!entry) {
        const port = late.get(message2.id);
        if (port) {
          late.delete(message2.id);
          heard(port);
        }
        return true;
      }
      heard(entry.port);
      switch (message2.type) {
        case "pageEngine.probed":
          if (entry.kind === "probe") entry.settle(message2.probe);
          break;
        case "pageEngine.chunk":
          if (entry.kind === "chat") {
            entry.arm();
            entry.queue.push(message2.chunk);
          }
          break;
        case "pageEngine.alive":
          if (entry.kind === "chat") entry.arm();
          break;
        case "pageEngine.end":
          if (entry.kind === "chat") {
            entry.disarm();
            pending.delete(message2.id);
            entry.queue.end();
          }
          break;
        case "pageEngine.error":
          pending.delete(message2.id);
          if (entry.kind === "chat") {
            entry.disarm();
            entry.queue.fail(new PageEngineError(message2.status, message2.code, message2.message));
          } else entry.settle(null);
          break;
      }
      return true;
    },
    drop(port) {
      heardAt.delete(port);
      for (const [id, entry] of [...pending]) {
        if (entry.port !== port) continue;
        if (entry.kind === "probe") entry.settle(null);
        else {
          entry.disarm();
          pending.delete(id);
          entry.queue.fail(detached(options.detachedMessage ?? "The engine serving this model went away."));
        }
      }
    }
  };
}

// src/pageEngines/remote/engineWorker.ts
var ENGINE_WORKER_IDLE_MS = 5 * 6e4;
var ENGINE_WORKER_INVALIDATE = "engineWorker.invalidate";
var ENGINE_WORKER_FATAL = "engineWorker.fatal";
var ENGINE_WORKER_CRASH_LIMIT = 2;
var ENGINE_WORKER_CRASH_WINDOW_MS = 10 * 6e4;
var MODEL_KEEPS_CRASHING = "model_keeps_crashing";
var ORDERLY = /* @__PURE__ */ new Set(["idle", "disposed", "spawn_failed", "restart"]);
var modelKey = (runtime, model) => `${String(runtime)}/${typeof model === "string" ? model : ""}`;
function createEngineWorker(options) {
  const idleMs = options.idleMs ?? ENGINE_WORKER_IDLE_MS;
  const warn = options.warn ?? ((message2) => console.warn(message2));
  const now2 = options.now ?? (() => Date.now());
  let live;
  const crashes = /* @__PURE__ */ new Map();
  const failed = /* @__PURE__ */ new Set();
  const recordCrash = (key) => {
    const at = now2();
    const recent = (crashes.get(key) ?? []).filter((t) => at - t < ENGINE_WORKER_CRASH_WINDOW_MS);
    recent.push(at);
    crashes.set(key, recent);
    if (recent.length >= ENGINE_WORKER_CRASH_LIMIT && !failed.has(key)) {
      failed.add(key);
      warn(`engine worker: ${key} crashed ${recent.length}\xD7 in ${ENGINE_WORKER_CRASH_WINDOW_MS / 6e4} min; not loading it again this session`);
    }
  };
  const stop = (gen, reason) => {
    if (live !== gen) return;
    live = void 0;
    if (gen.timer) clearTimeout(gen.timer);
    if (!ORDERLY.has(reason)) for (const key of new Set(gen.open.values())) recordCrash(key);
    void gen.handle.then((h) => h.terminate(), () => void 0);
    options.onStopped(gen.port, reason);
  };
  const touch = (gen) => {
    if (gen.timer) clearTimeout(gen.timer);
    gen.timer = void 0;
    if (gen.open.size === 0 && idleMs > 0 && Number.isFinite(idleMs)) gen.timer = setTimeout(() => stop(gen, "idle"), idleMs);
  };
  const withoutFailed = (message2) => {
    const probe = message2.probe;
    if (!probe || failed.size === 0) return message2;
    const models = probe.models.filter((m) => !failed.has(modelKey(probe.provider, m.model)));
    if (models.length === probe.models.length) return message2;
    return { ...message2, probe: models.length > 0 ? { ...probe, models } : null };
  };
  const start = () => {
    const gen = { open: /* @__PURE__ */ new Map() };
    const events = {
      onMessage(message2) {
        if (live !== gen) return;
        const m = message2;
        if (m && m.type === ENGINE_WORKER_FATAL) {
          warn(`engine worker trapped (${String(m.message ?? "fatal")}); starting a fresh one on the next request`);
          stop(gen, "fatal");
          return;
        }
        if (m && (m.type === "pageEngine.end" || m.type === "pageEngine.error") && typeof m.id === "string") gen.open.delete(m.id);
        options.onMessage(m && m.type === "pageEngine.probed" ? withoutFailed(m) : message2);
        touch(gen);
      },
      onGone(reason) {
        if (live !== gen) return;
        warn(`engine worker stopped (${reason})`);
        stop(gen, reason);
      }
    };
    gen.handle = Promise.resolve().then(() => options.spawn(events));
    gen.handle.catch((e) => {
      warn(`engine worker could not start (${e instanceof Error ? e.message : String(e)})`);
      stop(gen, "spawn_failed");
    });
    gen.port = {
      post(message2) {
        const m = message2;
        if (m.type === "pageEngine.chat" && typeof m.id === "string") {
          const key = modelKey(m.runtime, m.body?.model);
          if (failed.has(key)) {
            const id = m.id;
            queueMicrotask(
              () => options.onMessage({
                type: "pageEngine.error",
                id,
                status: 503,
                code: MODEL_KEEPS_CRASHING,
                message: `${MODEL_KEEPS_CRASHING}: ${key} crashed this device's engine ${ENGINE_WORKER_CRASH_LIMIT} times; remove it or try another model`
              })
            );
            return;
          }
          gen.open.set(m.id, key);
        }
        if (m.type === "pageEngine.abort" && typeof m.id === "string") gen.open.delete(m.id);
        touch(gen);
        void gen.handle.then((h) => h.post(message2), () => void 0);
      }
    };
    live = gen;
    touch(gen);
    return gen;
  };
  return {
    port: () => (live ?? start()).port,
    running: () => live !== void 0,
    invalidate() {
      live?.port.post({ type: ENGINE_WORKER_INVALIDATE });
    },
    dispose() {
      if (live) stop(live, "disposed");
    },
    restart(reason) {
      if (!live) return;
      warn(`engine worker restarting (${reason})`);
      stop(live, "restart");
    }
  };
}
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

// src/pageEngines/webgpu.ts
import {
  WEBGPU_ADAPTER_TIMEOUT_MS,
  probeWebGpuAdapter
} from "@seanhogg/builderforce-memory-engine/device";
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
async function webGpuSupport(gpu, timeoutMs = WEBGPU_ADAPTER_TIMEOUT_MS) {
  const probe = await probeWebGpuAdapter({ timeoutMs, ...gpu !== void 0 ? { gpu } : {} });
  if (probe.error !== void 0) reportPageEngineFailure("webllm", "support", probe.error);
  return supportOf(probe);
}

// src/pageEngines/bfiSupport.ts
import { detectWasmSimd, probeDeviceMemoryBytes } from "@seanhogg/builderforce-memory-engine/device";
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
function withPeerBackends(own, backends, peer) {
  const local = restrictBackends(own, backends);
  if (!peer) return local;
  const top = backends.includes("webgpu") ? local : { ...local, ...topLevel(peer) };
  return {
    ...top,
    backends: {
      ...backends.includes("webgpu") ? pick(local, "webgpu") : pick(peer, "webgpu"),
      ...backends.includes("cpu") ? pick(local, "cpu") : pick(peer, "cpu")
    }
  };
}
function topLevel(s) {
  const { backends: _backends, ...rest } = s;
  return rest;
}
function pick(s, key) {
  const value = s.backends?.[key];
  return value ? { [key]: value } : {};
}
async function bfiSupportWithoutWasm(deviceMemoryBytes = probeDeviceMemoryBytes()) {
  const simd = detectWasmSimd();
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

// src/pageEngines/bfiWorkerEngine.ts
var bfiWorkerFrame = (data) => data && typeof data === "object" && typeof data.type === "string" && data.type.startsWith("bfi.") ? data : void 0;
function createBfiWorkerEngine(options) {
  const timeoutMs = options.timeoutMs ?? 2e4;
  const backends = options.backends ?? ["webgpu", "cpu"];
  const client = createPageEngineClient({
    probeTimeoutMs: timeoutMs,
    unavailableMessage: "The bfi worker could not start.",
    detachedMessage: "The bfi worker stopped while answering."
  });
  const supports = /* @__PURE__ */ new Map();
  let seq = 0;
  let threadsOffered = true;
  let threadRestarts = 0;
  const reads = /* @__PURE__ */ new Map();
  const replyToStore = async (f) => {
    const store = options.store;
    if (!store) throw new Error("no store on this page");
    switch (f.op) {
      case "status":
        return store.status(f.ref);
      case "open": {
        if (!store.open) throw new Error("this page store cannot be read");
        const { stream, bytes } = await store.open(f.ref);
        const handle = `r${++seq}`;
        reads.set(handle, stream.getReader());
        return { handle, bytes };
      }
      case "read": {
        const reader = reads.get(f.handle);
        if (!reader) return null;
        const next = await reader.read();
        if (next.done) {
          reads.delete(f.handle);
          return null;
        }
        return next.value instanceof Uint8Array ? next.value : new Uint8Array(next.value);
      }
      case "close": {
        const reader = reads.get(f.handle);
        reads.delete(f.handle);
        await reader?.cancel().catch((e) => reportPageEngineFailure("bfi", "cancel", e));
        return void 0;
      }
    }
  };
  const closeReads = () => {
    for (const reader of reads.values()) void reader.cancel().catch((e) => reportPageEngineFailure("bfi", "cancel", e));
    reads.clear();
  };
  const worker = createEngineWorker({
    async spawn(events) {
      const w = options.create();
      w.addEventListener("message", (event) => events.onMessage(event.data));
      w.addEventListener("error", (event) => events.onGone(event.message ?? "error"));
      w.addEventListener("messageerror", () => events.onGone("messageerror"));
      const threads = threadsOffered ? await options.threads?.() : void 0;
      const init = {
        type: "bfi.init",
        wasmUrl: String(await options.wasmUrl()),
        ...threads ? { threads } : {},
        ...options.backends ? { backends: options.backends } : {},
        ...options.relayStore ? { relayStore: true } : {}
      };
      w.postMessage(init);
      return { post: (message2) => w.postMessage(message2), terminate: () => w.terminate() };
    },
    onMessage(message2) {
      const f = bfiWorkerFrame(message2);
      if (!f) {
        client.receive(message2);
        return;
      }
      if (f.type === "bfi.supported") {
        supports.get(f.id)?.(f.support ?? BFI_UNSUPPORTED);
        supports.delete(f.id);
      } else if (f.type === "bfi.store") {
        void replyToStore(f).then(
          (result) => f.id && worker.running() && worker.port().post({ type: "bfi.stored", id: f.id, ok: true, result }),
          (e) => f.id && worker.running() && worker.port().post({ type: "bfi.stored", id: f.id, ok: false, error: errorMessage(e) })
        );
      } else if (f.type === "bfi.threadsFailed") {
        console.warn(`bfi: the threaded build did not start (${f.message}); restarting single-threaded`);
        threadsOffered = false;
        threadRestarts++;
        worker.restart("threads_failed");
      }
    },
    onStopped(port) {
      client.drop(port);
      closeReads();
      for (const settle of [...supports.values()]) settle(BFI_UNSUPPORTED);
      supports.clear();
    },
    ...options.idleMs !== void 0 ? { idleMs: options.idleMs } : {}
  });
  const anyDownloaded = () => options.store ? anyBfiModelDownloaded(options.store) : Promise.resolve(true);
  const onceMore = async (ask, failed) => {
    const before = threadRestarts;
    const value = await ask();
    return failed(value) && threadRestarts !== before ? ask() : value;
  };
  const ownSupport = () => {
    const id = `s${++seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => settle(BFI_UNSUPPORTED), timeoutMs);
      function settle(support) {
        clearTimeout(timer);
        supports.delete(id);
        resolve(support);
      }
      supports.set(id, settle);
      worker.port().post({ type: "bfi.support", id });
    });
  };
  const engine = client.engine("bfi", BFI_ENGINE_BASE_URL, () => worker.port());
  async function* retried(body, signal) {
    for (let attempt = 0; ; attempt++) {
      const before = threadRestarts;
      let yielded = false;
      try {
        for await (const chunk of await engine.chatCompletions(body, signal)) {
          yielded = true;
          yield chunk;
        }
        return;
      } catch (e) {
        const cutOff = e instanceof PageEngineError && e.code === "page_engine_detached" && threadRestarts !== before;
        if (yielded || attempt > 0 || !cutOff || signal?.aborted) throw e;
      }
    }
  }
  return {
    ...engine,
    async probe(probeOptions) {
      if (!await anyDownloaded()) return null;
      return onceMore(() => engine.probe(probeOptions), (probe) => probe === null);
    },
    invalidate() {
      worker.invalidate();
    },
    // A refusal surfaces on the first `next()`, before anything streamed — where the
    // shim answers it with its status, exactly as an in-place engine's would.
    chatCompletions: async (body, signal) => retried(body, signal),
    async support() {
      const [own, peer] = await Promise.all([
        (async () => {
          if (!await anyDownloaded()) return bfiSupportWithoutWasm();
          return onceMore(ownSupport, (s) => s === BFI_UNSUPPORTED);
        })(),
        // A peer that cannot answer leaves this host's own record standing.
        options.peerSupport?.().catch((e) => {
          reportPageEngineFailure("bfi", "support", e);
          return void 0;
        })
      ]);
      return withPeerBackends(own, backends, peer);
    },
    dispose() {
      worker.dispose();
      closeReads();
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
  let loaded = 0;
  const counted = res.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        if (loaded > total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
        options.onProgress?.(Math.min(1, loaded / total));
        controller.enqueue(chunk);
      },
      flush() {
        if (loaded !== total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
      }
    })
  );
  await store.putStream(key, counted, { size: total });
}

// ../packages/local-inference/src/modelStore/contentAddressedCache.ts
import { Sha256 } from "@seanhogg/builderforce-memory/retrieval";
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
        const hash = new Sha256();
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

// ../packages/local-inference/src/modelStore/deferredLocalModelStore.ts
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

// ../packages/local-inference/src/modelStore/idbModelStore.ts
import { lazyIdbStore } from "@seanhogg/builderforce-memory/idb";

// ../packages/local-inference/src/modelStore/localModelStore.ts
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

// src/pageEngines/hfModelStore.ts
function createHfModelStore2(options = {}) {
  return createHfModelStore({
    ...options,
    onFailure: (stage, error) => reportPageEngineFailure("bfi", stage, error)
  });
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
function parseCompatibilityKey(key) {
  const [modelId, weightsHash, tokenizerId, positionalConfig, attentionConfig] = key.split(SEP);
  return {
    modelId: modelId ?? "",
    weightsHash: weightsHash ?? "",
    tokenizerId: tokenizerId ?? "",
    positionalConfig: positionalConfig ?? "",
    attentionConfig: attentionConfig ?? ""
  };
}
function compatibilityEquals(a, b) {
  return a.modelId === b.modelId && a.weightsHash === b.weightsHash && a.tokenizerId === b.tokenizerId && a.positionalConfig === b.positionalConfig && a.attentionConfig === b.attentionConfig;
}
function exactPrefixLength(cached, query) {
  const n = Math.min(cached.length, query.length);
  let i = 0;
  while (i < n && cached[i] === query[i]) i++;
  return i;
}

// src/execution/kvcache/quant.ts
var QUALITY = {
  fp16: 1,
  q8: 0.99,
  q5: 0.97,
  q4: 0.94
};
function nativeQuality(q) {
  return QUALITY[q];
}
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
function bandwidthBytes(params, plan, tokens, kvDim) {
  const weightBytes = params * plan.bytesPerParam;
  const kvBytes = tokens * kvDim * plan.bytesPerParam;
  return weightBytes + kvBytes;
}
var DEFAULT_QUALITY_TOLERANCE = 0.08;
function defaultQualityScorer(input) {
  const q = nativeQuality(input.quantization) / nativeQuality(input.baselineQuantization);
  if (!input.baselineOutput) return q;
  const a = input.output;
  const b = input.baselineOutput;
  const n = Math.max(a.length, b.length, 1);
  let same = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a.charCodeAt(i) === b.charCodeAt(i)) same++;
  }
  const overlap = same / n;
  return Math.min(1, q * 0.5 + overlap * 0.5);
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
import {
  detectCrossOriginIsolated,
  detectSharedArrayBuffer,
  detectWasmSimd as detectWasmSimd2,
  hasWebGpu,
  probeHardwareConcurrency,
  probeRamBytes
} from "@seanhogg/builderforce-memory-engine/device";
import { estimateTokens } from "@seanhogg/builderforce-memory/tokens";

// src/execution/clock.ts
function now() {
  const g = globalThis;
  return g.performance?.now?.() ?? Date.now();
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
    cores: probeHardwareConcurrency() ?? 4,
    wasmSimd: detectWasmSimd2(),
    webgpu: hasWebGpu(),
    crossOriginIsolated: detectCrossOriginIsolated(),
    sharedArrayBuffer: detectSharedArrayBuffer(),
    ramBytes: probeRamBytes()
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
      promptTokens: Math.max(1, estimateTokens(request.prompt)),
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
function variance(stat) {
  if (stat.n < 2) return 0;
  return stat.m2 / (stat.n - 1);
}
function ucb1(stat, totalN) {
  if (stat.n <= 0) return Number.POSITIVE_INFINITY;
  const reward = 1 / (1 + Math.max(0, stat.mean));
  const bonus = Math.sqrt(2 * Math.log(Math.max(totalN, 1)) / stat.n);
  return reward + bonus;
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

// src/execution/kvcache/lru.ts
var LruCache = class {
  constructor(maxBytes) {
    this.maxBytes = maxBytes;
  }
  maxBytes;
  map = /* @__PURE__ */ new Map();
  used = 0;
  get size() {
    return this.map.size;
  }
  get bytes() {
    return this.used;
  }
  has(key) {
    return this.map.has(key);
  }
  get(key) {
    const node = this.map.get(key);
    if (!node) return void 0;
    this.map.delete(key);
    this.map.set(key, node);
    return node.value;
  }
  peek(key) {
    return this.map.get(key)?.value;
  }
  /**
   * Insert or replace `key`, evicting least-recently-used entries until the
   * cache is back inside `maxBytes`. Returns every key that left the cache —
   * including `key` itself when the new value is larger than `maxBytes` and
   * replaced a resident value (a rejected NEW key is simply not inserted).
   */
  set(key, value, bytes) {
    const evicted = [];
    const size = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
    const existed = this.remove(key);
    if (size > this.maxBytes) {
      if (existed) evicted.push(key);
      return evicted;
    }
    this.map.set(key, { key, value, bytes: size });
    this.used += size;
    for (const victim of this.map.keys()) {
      if (this.used <= this.maxBytes) break;
      if (victim === key) continue;
      this.remove(victim);
      evicted.push(victim);
    }
    return evicted;
  }
  delete(key) {
    return this.remove(key);
  }
  clear() {
    this.map.clear();
    this.used = 0;
  }
  /** Keys, least recently used first. */
  keys() {
    return [...this.map.keys()];
  }
  remove(key) {
    const node = this.map.get(key);
    if (!node) return false;
    this.map.delete(key);
    this.used -= node.bytes;
    return true;
  }
};

// src/execution/kvcache/paged.ts
function kvBytesPerToken(layers, kvDim, elementBytes = 1) {
  return layers * kvDim * 2 * elementBytes;
}
var FNV_OFFSET = 2166136261;
var FNV_PRIME = 16777619;
var MIX_SEED = 2538058380;
var MIX_PRIME = 1540483477;
function chainHash(parent, tokens) {
  let a = FNV_OFFSET;
  let b = MIX_SEED ^ tokens.length;
  for (let i = 0; i < parent.length; i++) {
    const c = parent.charCodeAt(i);
    a = Math.imul(a ^ c, FNV_PRIME);
    b = Math.imul(b ^ c, MIX_PRIME);
    b ^= b >>> 13;
  }
  for (const token of tokens) {
    const t = token | 0;
    for (let shift = 0; shift < 32; shift += 8) {
      const byte = t >>> shift & 255;
      a = Math.imul(a ^ byte, FNV_PRIME);
      b = Math.imul(b ^ byte, MIX_PRIME);
      b ^= b >>> 15;
    }
  }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}.${tokens.length}`;
}
function sameTokens(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function isPrefixOf(prefix, tokens, offset) {
  if (offset + prefix.length > tokens.length) return false;
  for (let i = 0; i < prefix.length; i++) if (prefix[i] !== tokens[offset + i]) return false;
  return true;
}
var PagedKvCache = class {
  constructor(maxBytes, pageTokens, bytesPerToken) {
    this.maxBytes = maxBytes;
    this.pageTokens = pageTokens;
    this.bytesPerToken = bytesPerToken;
    this.lru = new LruCache(maxBytes);
  }
  maxBytes;
  pageTokens;
  bytesPerToken;
  lru;
  /** Partial (shorter than pageTokens) pages, by parent id. Entries leave with their page. */
  tails = /* @__PURE__ */ new Map();
  tailParent = /* @__PURE__ */ new Map();
  nextSerial = 1;
  evictions = 0;
  hits = 0;
  misses = 0;
  get pages() {
    return this.lru.size;
  }
  get bytes() {
    return this.lru.bytes;
  }
  lookup(compat, tokens) {
    const compatKey = encodeCompatibilityKey(compat).key;
    const pages = [];
    let parent = chainHash(compatKey, []);
    let parentSerial = 0;
    let matched = 0;
    while (matched < tokens.length) {
      const slice = tokens.slice(matched, matched + this.pageTokens);
      const page = this.residentPage(chainHash(parent, slice), compatKey, parent, parentSerial, slice);
      if (page) {
        pages.push(page);
        matched += page.tokens.length;
        parent = page.id;
        parentSerial = page.serial;
        if (page.tokens.length < this.pageTokens) break;
        continue;
      }
      const tail = this.longestTail(parent, parentSerial, compatKey, tokens, matched);
      if (tail) {
        pages.push(tail);
        matched += tail.tokens.length;
      }
      break;
    }
    if (matched === 0) {
      this.misses++;
      return { matched: 0, pages: [], compatKey };
    }
    this.hits++;
    return { matched, pages, compatKey };
  }
  /**
   * Store (or extend) a sequence under a compatibility key. Pages covering
   * tokens already resident are reused; new pages are inserted and may
   * trigger LRU eviction of the least-recently-used pages.
   */
  put(compat, tokens) {
    const compatKey = encodeCompatibilityKey(compat).key;
    let parent = chainHash(compatKey, []);
    let parentSerial = 0;
    let evictedThis = 0;
    for (let i = 0; i < tokens.length; i += this.pageTokens) {
      const slice = tokens.slice(i, i + this.pageTokens);
      const id = chainHash(parent, slice);
      let page = this.residentPage(id, compatKey, parent, parentSerial, slice);
      if (!page) {
        page = {
          id,
          compatKey,
          parentId: parent,
          serial: this.nextSerial++,
          parentSerial,
          tokens: slice,
          bytes: slice.length * this.bytesPerToken
        };
        this.forgetTail(id);
        const evicted = this.lru.set(id, page, page.bytes);
        this.evictions += evicted.length;
        evictedThis += evicted.length;
        this.dropEvicted(evicted);
        if (!this.lru.has(id)) break;
        if (slice.length < this.pageTokens) this.rememberTail(parent, id);
      }
      parent = id;
      parentSerial = page.serial;
    }
    return { evicted: evictedThis };
  }
  clear() {
    this.lru.clear();
    this.tails.clear();
    this.tailParent.clear();
    this.evictions = 0;
    this.hits = 0;
    this.misses = 0;
  }
  /** A resident page whose identity is verified, touched as most recently used. */
  residentPage(id, compatKey, parent, parentSerial, slice) {
    const page = this.lru.peek(id);
    if (!page || !this.childOf(page, compatKey, parent, parentSerial) || !sameTokens(page.tokens, slice)) {
      return void 0;
    }
    this.lru.get(id);
    return page;
  }
  childOf(page, compatKey, parent, parentSerial) {
    return page.compatKey === compatKey && page.parentId === parent && page.parentSerial === parentSerial;
  }
  /** Longest resident partial page under `parent` whose tokens continue the query at `offset`. */
  longestTail(parent, parentSerial, compatKey, tokens, offset) {
    const ids = this.tails.get(parent);
    if (!ids) return void 0;
    let best;
    for (const id of ids) {
      const page = this.lru.peek(id);
      if (!page || !this.childOf(page, compatKey, parent, parentSerial)) continue;
      if (!isPrefixOf(page.tokens, tokens, offset)) continue;
      if (!best || page.tokens.length > best.tokens.length) best = page;
    }
    if (best) this.lru.get(best.id);
    return best;
  }
  rememberTail(parent, id) {
    let ids = this.tails.get(parent);
    if (!ids) {
      ids = /* @__PURE__ */ new Set();
      this.tails.set(parent, ids);
    }
    ids.add(id);
    this.tailParent.set(id, parent);
  }
  forgetTail(id) {
    const parent = this.tailParent.get(id);
    if (parent === void 0) return;
    this.tailParent.delete(id);
    const ids = this.tails.get(parent);
    if (!ids) return;
    ids.delete(id);
    if (ids.size === 0) this.tails.delete(parent);
  }
  /**
   * Evicted pages leave every index with them. A descendant of an evicted
   * page stays resident until the LRU reaches it, but is unreachable: lookup
   * stops at the first missing page, so it is a miss and recompute.
   */
  dropEvicted(ids) {
    for (const id of ids) this.forgetTail(id);
  }
  /** Number of tail-index entries (diagnostics / bound checks). */
  get indexedTails() {
    return this.tailParent.size;
  }
};

export {
  BROWSER_ENGINE_BASE_URL,
  BFI_ENGINE_BASE_URL,
  WEBLLM_ENGINE_BASE_URL,
  isOnDeviceRuntimeId,
  isServerStampedRuntimeId,
  normalizeLocalRuntimeId,
  localRuntime,
  createPushStream,
  formatLocalModelRef,
  parseLocalModelRef,
  canonicalLocalModelRef,
  clientPinOf,
  isLocalModelRef,
  runsOnDevice,
  GATEWAY_ATTEMPT_TARGET,
  servedIdentity,
  servedOnDevice,
  hostedDirectRef,
  pricedId,
  normalizeLocalBaseUrl,
  localChatCompletionsUrl,
  rewriteToLocalUrl,
  fetchLocal,
  localAuthHeaders,
  isServableLocalModel,
  localModelLabel,
  localCatalogModel,
  localCatalogFor,
  LOCAL_PICKER_GROUPS,
  localPickerView,
  cpuMemoryCeiling,
  localModelFit,
  bytesPerParam,
  localFirstPlan,
  runLocalFirst,
  PAGE_ENGINE_REQUEST_TYPES,
  PAGE_ENGINE_REPLY_TYPES,
  isPageEngineReply,
  isPageEngineRequest,
  servePageEngines,
  createPageEngineClient,
  ENGINE_WORKER_IDLE_MS,
  ENGINE_WORKER_INVALIDATE,
  ENGINE_WORKER_FATAL,
  createEngineWorker,
  serveEngineWorker,
  isWasmTrap,
  webGpuSupport,
  BFI_UNSUPPORTED,
  anyBfiModelDownloaded,
  restrictBackends,
  bfiSupportWithoutWasm,
  bfiWorkerFrame,
  createBfiWorkerEngine,
  hfResolveUrl,
  createLocalModelStore,
  deferredLocalModelStore,
  createHfModelStore2 as createHfModelStore,
  catalogProbe,
  encodeCompatibilityKey,
  parseCompatibilityKey,
  compatibilityEquals,
  exactPrefixLength,
  kvBytesPerToken,
  PagedKvCache,
  planQuantization,
  bandwidthBytes,
  DEFAULT_QUALITY_TOLERANCE,
  defaultQualityScorer,
  now,
  planExecution,
  probeHardware,
  createAdaptiveController,
  emptyStat,
  observeStat,
  variance,
  ucb1,
  fingerprintWorkload,
  observationFromExecution,
  createLearner,
  DEVICE_STRATEGIES,
  deviceStrategyOf,
  configPatchFromDeltas,
  createControllerTuning
};
//# sourceMappingURL=chunk-DPTPOANE.mjs.map