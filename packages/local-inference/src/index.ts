/**
 * `@seanhogg/builderforce-local-inference` — LOCAL FIRST (CPU/GPU), failover to cloud inference.
 * (Consumers inside this repo still import it by the workspace alias `@builderforce/local-inference`
 * until phase 2 repoints them.)
 *
 * Shared by every client that runs the agent loop on the user's machine (the VS Code
 * extension today, the Chrome extension next), so "which runtimes exist, what do they
 * serve, which model may take this turn, and when do we fall back to the cloud" is
 * answered once:
 *
 *  - the runtime REGISTRY (`bfi serve`, Ollama, FreeToken, the page engines — WebGPU
 *    `bfi`, WebLLM, the browser's built-in model — and Kimi Code) and the
 *    `local/<runtime>/<model>` ref grammar;
 *  - the page engines' model CATALOG (WebLLM's rows generated from the library), the
 *    device FIT check a picker runs before a download, and the PICKER layout (curated
 *    rows by use, the rest behind "All models");
 *  - a never-throwing PROBE of what each runtime serves and can do;
 *  - the `CatalogView` binding that makes `@builderforce/model-router` price local at 0;
 *  - the PLAN (capable local model first, then the cloud) and the FAILOVER rule that
 *    runs it without ever splicing two answers together.
 *
 *  - the ONE model-weight STORE port (IndexedDB, Cache Storage and memory adapters), the
 *    catalog-keyed `HfModelStore` view, the download pipeline and the picker's
 *    `LocalModelStore` facade;
 *  - `createPushStream`, the one callback-to-async-iterable queue.
 *
 * Pure and host-neutral: `fetch` is injected, nothing touches Node, `vscode` or
 * `chrome`. The binding to the shared streamer is brain-embedded's
 * `localFirstTransport` (`createLocalFirstStream`, `completeLocalFirst`); settings and
 * endpoint discovery stay with each host.
 */

export {
  BFI_ENGINE_BASE_URL,
  BROWSER_ENGINE_BASE_URL,
  WEBLLM_ENGINE_BASE_URL,
  HOST_FALLBACK_RUNTIMES,
  HTTP_LOCAL_RUNTIMES,
  LOCAL_RUNTIMES,
  LOCAL_RUNTIME_IDS,
  LEGACY_RUNTIME_IDS,
  ON_DEVICE_RUNTIME_IDS,
  SERVER_STAMPED_RUNTIME_IDS,
  isLocalRuntimeId,
  isOnDeviceRuntimeId,
  isServerStampedRuntimeId,
  normalizeLocalRuntimeId,
  localRuntime,
  type LocalEndpoint,
  type LocalEndpoints,
  type LocalRuntime,
  type LocalRuntimeId,
  type LocalRuntimeReach,
  type LocalToolSupport,
  type OnDeviceRuntimeId,
  type PageRuntimeId,
  type ServerStampedRuntimeId,
} from './runtimes.js';
export { createPushStream, type PushStream } from './pushStream.js';
export {
  LOCAL_MODEL_CACHE,
  createCacheStorageModelStore,
  createHfModelStore,
  createIdbModelStore,
  createLocalModelStore,
  createMemoryModelStore,
  deferredLocalModelStore,
  done as idbDone,
  downloadModel,
  hfResolveUrl,
  lazyIdbStore,
  openIdbStore,
  request as idbRequest,
  type BuiltInModelEntry,
  type BuiltInModelsPort,
  type CacheStorageModelStoreOptions,
  type EngineModelCache,
  type HfFetch,
  type HfModelStore,
  type HfModelStoreOptions,
  type IdbModelStoreOptions,
  type IdbStore,
  type IdbStoreConfig,
  type LocalModelRow,
  type LocalModelState,
  type LocalModelStore,
  type LocalModelStoreOptions,
  type ModelDownloadOptions,
  type ModelDownloadSource,
  type ModelFetch,
  type ModelStore,
  type ModelStoreEntry,
  type ModelStoreFailureSink,
  type ModelStoreInput,
  type ModelStoreStage,
  type ModelStoreStream,
  type ModelStoreValueFormat,
} from './modelStore/index.js';
export { LOCAL_MODEL_PREFIX, canonicalLocalModelRef, clientPinOf, formatLocalModelRef, isLocalModelRef, parseLocalModelRef, runsOnDevice, GATEWAY_ATTEMPT_TARGET, hostedCatalogId, hostedDirectRef, pricedId, servedIdentity, servedOnDevice, servedRef, type ServedIdentity, type ServedResult } from './ref.js';
export {
  GATEWAY_COMPLETIONS_PATH,
  LOCAL_COMPLETIONS_PATH,
  fetchLocal,
  localAuthHeaders,
  localChatCompletionsUrl,
  localModelsUrl,
  matchLocalChatEndpoint,
  normalizeLocalBaseUrl,
  rewriteToLocalUrl,
} from './endpoint.js';
export { BFI_DISCOVERY_ENV, BFI_DISCOVERY_RELATIVE_PATH, parseBfiDiscovery } from './discovery.js';
export {
  DEFAULT_PROBE_TIMEOUT_MS,
  createLocalRuntimeProber,
  ollamaLoadedModels,
  ollamaResidentModel,
  isServableLocalModel,
  localModelLabel,
  probeLocalRuntimes,
  type FetchLike,
  type LocalModel,
  type LocalProbeOptions,
  type LocalRuntimeProbe,
  type LocalRuntimeProber,
  type OllamaLoadedModel,
} from './probe.js';
export { localCatalogView } from './catalogView.js';
export { BFI_CPU_LIMITS } from './bfiLimits.generated.js';
export {
  ENGINE_BY_FORMAT,
  LOCAL_MODEL_CATALOG,
  LOCAL_MODEL_USES,
  ONNX_BONSAI_CATALOG,
  isLocalChatModel,
  localCatalogFor,
  localCatalogModel,
  localEngineFor,
  type LocalCatalogModel,
  type LocalModelEntry,
  type LocalModelFormat,
  type LocalModelSource,
  type LocalModelUse,
} from './catalog.js';
export {
  LOCAL_PICKER_GROUPS,
  localPickerGroup,
  localPickerView,
  type LocalPickerGroup,
  type LocalPickerOptions,
  type LocalPickerRow,
  type LocalPickerView,
} from './catalogPicker.js';
export {
  VRAM_PER_MAX_BUFFER,
  assumedDeviceMemoryBytes,
  cpuMemoryCeiling,
  deviceMemoryFit,
  localModelFit,
  type DeviceMemoryFit,
  type LocalBackend,
  type DeviceNavigatorLike,
  type LocalCpuSupport,
  type LocalDeviceSupport,
  type LocalModelFit,
  type LocalModelUnfit,
  type LocalWebGpuSupport,
} from './fit.js';
export { bytesPerParam, estimateWeightBytes } from './weightBytes.js';
export {
  localFirstPlan,
  localModelUnfitReason,
  type ByoOrderQuery,
  type LocalFirstAccount,
  type LocalFirstAccounts,
  type LocalFirstAttempt,
  type LocalFirstInput,
  type LocalFirstWorkload,
} from './plan.js';
export {
  LocalFirstUnavailableError,
  runLocalFirst,
  type LocalFirstAttemptRecord,
  type LocalFirstOutcome,
  type LocalFirstRunOptions,
  type LocalFirstRunResult,
} from './failover.js';
export {
  LOGPROB_ENGINE_ORDER,
  createLogprobPort,
  httpLogprobEngine,
  labelLogprobsRequest,
  readLabelLogprobs,
  residentModelTracker,
  type LabelLogprobPort,
  type LogprobEngine,
} from './logprobs.js';
export {
  OLLAMA_EMBED_TIMEOUT_MS,
  ollamaEmbed,
  ollamaEmbedFingerprint,
  ollamaEmbedder,
  ollamaEmbedderSource,
  ollamaResidentEmbedModel,
  type LocalTextEmbedder,
  type ResidentEmbedModel,
} from './embed.js';
