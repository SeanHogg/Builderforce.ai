/**
 * `@seanhogg/builderforce-local-inference` — LOCAL FIRST (CPU/GPU), failover to cloud inference.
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
 *  - `createPushStream`, the one callback-to-async-iterable queue.
 *
 * The model-weight STORE (port, IndexedDB / Cache Storage / memory adapters, the download
 * pipeline, the catalog-keyed `HfModelStore` view and the picker's `LocalModelStore`
 * facade) needs the DOM lib, so it is the browser-only subpath
 * `@seanhogg/builderforce-local-inference/model-store`, never this runtime-neutral root.
 *
 * Pure and host-neutral: `fetch` is injected, nothing touches Node, `vscode` or
 * `chrome`. The binding to the shared streamer is brain-embedded's
 * `localFirstTransport` (`createLocalFirstStream`, `completeLocalFirst`); settings and
 * endpoint discovery stay with each host.
 */

export {
  API_KEY_RUNTIMES,
  isApiKeyRuntimeId,
  type ApiKeyRuntimeId,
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
  type LegacyRuntimeId,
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
export { LOCAL_MODEL_PREFIX, canonicalLocalModelRef, clientPinOf, formatLocalModelRef, isLocalModelRef, isTenantModelRef, parseDirectModelRef, parseLocalModelRef, runsOnDevice, tenantArtifactIdOf, tenantArtifactOfRef, tenantModelId, tenantServedName, GATEWAY_ATTEMPT_TARGET, hostedCatalogId, hostedDirectRef, pricedId, servedIdentity, servedOnDevice, servedRef, type ServedIdentity, type ServedResult } from './ref.js';
export {
  GATEWAY_COMPLETIONS_PATH,
  LOCAL_COMPLETIONS_PATH,
  fetchLocal,
  localApiBase,
  localAuthHeaders,
  localChatCompletionsUrl,
  localModelsUrl,
  matchLocalChatEndpoint,
  normalizeLocalBaseUrl,
  rewriteToLocalUrl,
} from './endpoint.js';
export { WEBLLM_HOSTS_RELATIVE_PATH, BFI_DISCOVERY_ENV, BFI_DISCOVERY_RELATIVE_PATH, parseBfiAnnouncement, parseBfiDiscovery } from './discovery.js';
export type { BfiAnnouncement } from './discovery.js';
export {
  DEFAULT_PROBE_TIMEOUT_MS,
  createLocalRuntimeProber,
  bfiServerDetails,
  ollamaLoadedModels,
  ollamaResidentModel,
  isServableLocalModel,
  localModelLabel,
  probeLocalRuntimes,
  type FetchLike,
  type LocalProbeOptions,
  type LocalRuntimeProbe,
  type LocalRuntimeProber,
  type OllamaLoadedModel,
} from './probe.js';
export { checkApiKey, normalizeApiKey, type ApiKeyCheck } from './apiKeyCheck.js';
export type { LocalModel } from './localModel.js';
export { localCatalogView } from './catalogView.js';
// The machine store's path is pure (no DOM, no Node), so the root carries it too: a Node
// host reads it without pulling the browser-only `./model-store` adapters.
export { BFI_MODELS_DIR_ENV, defaultModelStoreDir, joinStorePath, type ModelStoreEnv } from './modelStore/storeDir.js';
export {
  tenantCatalogRows,
  tenantRowsOfManifests,
  isSafeArtifactId,
  isSafeArtifactPath,
  tenantModelRef,
  TENANT_FILES_PATH,
  tenantFilePath,
  isTenantAdapterRow,
  localRefOfBfiModel,
  type TenantArtifactListing,
  type TenantArtifactFile,
} from './tenantCatalog.js';
export { randomTraceId, tenantRowTraceId } from './tenantTrace.js';
export { TENANT_SPAN_WITHHELD, tenantModelOwner, type TenantModelOwner } from './tenantOwner.js';
export { ownModelRefOwner, unnamedModelRef, type WorkspaceModelFacts } from './ownModelOwner.js';
export {
  resolveTenantAdapterBase,
  tenantAdapterSourceOf,
  tenantAdapterArchitectureRefusal,
  TENANT_ADAPTER_BASE_MISSING,
  TENANT_ADAPTER_ARCHITECTURE_MISMATCH,
  TENANT_ADAPTER_CONFIG_FILE,
  TENANT_ADAPTER_WEIGHTS_FILE,
  type TenantAdapterBase,
  type TenantAdapterSource,
} from './tenantAdapterBase.js';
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
  type HfFilePin,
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
  deviceArchitectures,
  deviceMemoryFit,
  localArchitectureRefusal,
  localModelFit,
  type DeviceMemoryFit,
  type EngineFitReport,
  type LocalBackend,
  type DeviceNavigatorLike,
  type LocalCpuSupport,
  type LocalDeviceSupport,
  type LocalModelFit,
  type LocalModelUnfit,
  type LocalWebGpuSupport,
} from './fit.js';
export { isDefaultExpertMemory } from './expertMemory.js';
export { EXPERT_KV_DTYPE, modelHasExperts, type ExpertSizes } from './expertPaging.js';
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
export { modelScreenForTenant, screenMessageModels, screenUsageModel } from './screenMessageModels.js';
