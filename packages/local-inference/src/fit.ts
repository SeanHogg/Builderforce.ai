/**
 * Can THIS device run a catalog model — and on which backend? Answered from what the
 * engine reports (WebGPU present, `shader-f16` offered, the largest buffer binding it
 * grants; for `bfi`, its CPU backend's memory budget too) before anyone downloads a
 * gigabyte to find out. Pure: the host asks its engine for the support record
 * (`BfiEngine.support()` or a WebGPU adapter read) and passes it in.
 *
 * WebGPU wins when the model fits it. A row that declares `requires.cpu` may otherwise
 * run on the engine's CPU backend (`bfi` compiled to wasm runs the native kernels in
 * wasm memory) when the device has the memory: its weights + the CPU KV budget + the
 * working set under the memory the browser will grant ({@link cpuMemoryCeiling}), and the
 * device's RAM at least the row's floor. Every constant is Rust's (`kv_plan`, generated
 * into `bfiLimits.generated.ts` at vendor time); the engine applies the same rule.
 *
 * A backend is offered only the GGUF families it loads ({@link deviceArchitectures}): a row of
 * a family no supported backend loads fits none, whatever the memory.
 *
 * Where the engine can read the downloaded file, the CPU decision is the file's OWN plan
 * (`LocalCpuSupport.fitReports`, `BfiEngine.fit`): the weights as they are held, the served
 * context's K/V cache and recurrent state, the working set, a merged LoRA adapter's F32 growth,
 * a draft, and where the experts go — the figures the load admits by, not the row's estimate.
 * The estimate below answers only while no exact report can be obtained (the model is not
 * downloaded, or the engine predates `fit`).
 */

import { LEGACY_GGUF_ARCHITECTURES, MODEL_ARCHITECTURE_UNSUPPORTED, localEngineRefusal } from '@builderforce/model-artifact';
import { BFI_CPU_LIMITS } from './bfiLimits.generated.js';
import type { LocalCatalogModel } from './catalog.js';
import { placeExperts } from './expertMemory.js';
import { heldWeightBytes, modelHasExperts, type ExpertSizes } from './expertPaging.js';
import { isTenantAdapterRow } from './tenantCatalog.js';

/** Where a model runs on this device. */
export type LocalBackend = 'webgpu' | 'cpu';

/** The engine's CPU backend (`BfiEngine.support().backends.cpu`). */
export interface LocalCpuSupport {
  supported: boolean;
  /** Built with WebAssembly SIMD128. */
  simd: boolean;
  /** Threads the kernels run on. */
  threads: number;
  /** The KV-cache budget a CPU load uses by default. */
  kvBudgetBytes?: number;
  /** Weights + KV + working set must fit under this (wasm32: 4 GiB). */
  maxMemoryBytes?: number;
  /** The device's RAM, when the host can read it (`navigator.deviceMemory`, `os.totalmem()`). */
  deviceMemoryBytes?: number;
  /** The GGUF families (`general.architecture`) this backend loads; absent from engines that
   *  predate the field, which load only qwen3. Empty when the backend is not supported. */
  architectures?: readonly string[];
  /** The weight types this backend runs, as the engine names them (`Q4_K`); absent = unknown, from an
   *  engine that predates the field, never "none". */
  weightTypes?: readonly string[];
  /** This host gives the engine the model file's path, so it can read a model's experts from disk. Set by the host. */
  pagesExperts?: boolean;
  /** What the experts of the downloaded models take, by ref, as the engine read it from their files. Set by the host. */
  expertSizes?: Readonly<Record<string, ExpertSizes>>;
  /** The memory the person gives a model's experts (`auto`, `all`, a size), as they wrote it. Set by the host. */
  expertMemory?: string | number;
  /** The engine's header-derived fit plan of the downloaded models, by ref (`BfiEngine.fit`). Set
   *  by the host; an engine without `fit` (or a model whose file cannot be read) has none, and
   *  the estimate below answers instead. */
  fitReports?: Readonly<Record<string, EngineFitReport>>;
}

/**
 * The load's own memory plan of one model file, from its header (`BfiEngine.fit`): the CPU
 * backend's figures, NOT a claim about a GPU allocation — `device` names the backend the plan is
 * for. What the plan could not derive exactly is named in `unknowns`, never silently estimated.
 */
export interface EngineFitReport {
  /** The backend the plan is for (`cpu`). */
  device: string;
  /** The file's model family (`general.architecture`), as the file says it. */
  architecture?: string;
  /** The K/V cache type the plan sizes with. */
  kvDtype?: string;
  /** `needBytes` is under the host's budget and the served context is not 0. */
  fits: boolean;
  /** What the model takes: weights (adapter merge growth included), K/V, state, working set and draft. */
  needBytes: number;
  /** The most the host lets a CPU load keep. */
  budgetBytes: number;
  /** The context a CPU load with the given options serves on this machine. */
  contextTokens: number;
  breakdown: {
    /** The weights as they are held in memory, without the adapter's merge growth. */
    weightsBytes: number;
    kvCacheBytes: number;
    recurrentStateBytes: number;
    workingSetBytes: number;
    /** What a step holds beside the working set (models with experts or only recurrent layers). */
    stepBytes: number;
    /** The adapter's safetensors, held while it merges (present with `loraAdapter`). */
    loraAdapterBytes?: number;
    /** The F32 growth of the merged targets over the packed weights (present with `loraAdapter`). */
    loraMergeBytes?: number;
    /** What a draft model is expected to take (present with one configured). */
    draftBytes?: number;
  };
  /** Present for a mixture-of-experts model: where a load with the given options puts them. */
  experts?: {
    totalBytes: number;
    memoryBytes: number;
    tokenBytes: number;
    minBudgetBytes: number;
    /** All in `memory`, read from `disk` through `budgetBytes`, or `refused` when not even the least fits. */
    placement: 'memory' | 'disk' | 'refused';
    budgetBytes?: number;
  };
  /** Why it does not fit, when it does not (the load's own refusal wording). */
  detail?: string;
  /** What the plan could not derive exactly (never silently estimated). */
  unknowns?: readonly string[];
}

/** The engine's WebGPU backend (`BfiEngine.support().backends.webgpu`). */
export interface LocalWebGpuSupport {
  supported: boolean;
  reason?: string;
  maxBufferBytes: number;
  maxStorageBufferBindingSizeBytes?: number;
  f16: boolean;
  /** As in {@link LocalCpuSupport.architectures}. */
  architectures?: readonly string[];
  /** As in {@link LocalCpuSupport.weightTypes}. */
  weightTypes?: readonly string[];
}

/** What the device offers. The top level is the WebGPU adapter (contract version 2);
 *  `backends` is present when the engine has more than one. Never requires creating a
 *  device. */
export interface LocalDeviceSupport {
  /** Version of the cross-language support record. */
  contractVersion?: 2;
  supported: boolean;
  /** Why WebGPU is unavailable, when `supported` is false. */
  reason?: string;
  f16: boolean;
  /** Adapter `maxBufferSize`: the largest allocatable GPU buffer. */
  maxBufferSizeBytes?: number;
  /** Adapter `maxStorageBufferBindingSize`: the largest storage-buffer binding. */
  maxStorageBufferBindingSizeBytes?: number;
  /** @deprecated Version 1 conflated the two limits. Use the explicit fields. */
  maxBufferBytes: number;
  /** Requested adapter preference, not a claim about the selected hardware. */
  requestedPowerPreference?: 'high-performance' | 'low-power';
  backends?: { webgpu?: LocalWebGpuSupport; cpu?: LocalCpuSupport };
  /** Refs of the models the GPU refused to load (too large, or a weight type it cannot run). */
  gpuRefused?: readonly string[];
}

/** Why a model cannot run here — a stable code a picker maps to copy. */
export type LocalModelUnfit =
  | typeof MODEL_ARCHITECTURE_UNSUPPORTED
  | 'webgpu_unavailable'
  | 'gpu_refused'
  | 'shader_f16_unavailable'
  | 'buffer_too_small'
  | 'vram_too_small'
  | 'memory_insufficient';

export type LocalModelFit =
  /** `readsFromDisk`: the memory holds only a part of the model's experts, and the others are read from its file while it
   *  answers. `unknown`: the model is larger than the memory, and whether that is enough is known only from its file,
   *  so after the download. `engineFit`: the engine's header-derived plan the decision goes by, when there is one. */
  | { fits: true; backend: LocalBackend; readsFromDisk?: true | 'unknown'; engineFit?: EngineFitReport }
  | { fits: false; reason: LocalModelUnfit; detail?: string; engineFit?: EngineFitReport };

/**
 * WebGPU reports no VRAM figure, only the largest single allocation (`maxBufferSize`).
 * A model whose stated GPU memory need exceeds this many such buffers is clearly beyond
 * the adapter; anything under it is left to the engine (advisory, never a false refusal).
 */
export const VRAM_PER_MAX_BUFFER = 8;

/** The slice of `navigator` the mobile test reads (a window's or a worker's). */
export interface DeviceNavigatorLike {
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: { mobile?: boolean };
}

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|Opera Mini|IEMobile/i;

/** Whether `nav` is a phone or tablet: the UA Client Hint when the browser sends it, else
 *  the user-agent string — with iPadOS, which reports a desktop Mac, caught by touch. */
function isMobileDevice(nav: DeviceNavigatorLike | undefined): boolean {
  if (!nav) return false;
  const hinted = nav.userAgentData?.mobile;
  if (typeof hinted === 'boolean') return hinted;
  const ua = nav.userAgent ?? '';
  return MOBILE_UA.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
}

/**
 * The RAM assumed where nobody reports it (no `navigator.deviceMemory`: Safari, Firefox):
 * Rust's conservative `ASSUMED_DEVICE_MEMORY_BYTES` on a phone or tablet, so it is never
 * offered a model it cannot hold, and `ASSUMED_DESKTOP_MEMORY_BYTES` on a desktop (or a
 * host with no navigator) — whose half is wasm32's 4 GiB cap. Both are generated
 * constants (`bfiLimits.generated.ts`).
 */
export function assumedDeviceMemoryBytes(
  nav: DeviceNavigatorLike | undefined = (globalThis as { navigator?: DeviceNavigatorLike }).navigator,
): number {
  return isMobileDevice(nav) ? BFI_CPU_LIMITS.assumedDeviceMemoryBytes : BFI_CPU_LIMITS.assumedDesktopMemoryBytes;
}

/**
 * The memory the CPU backend may plan to use on a device with `deviceMemoryBytes` of RAM:
 * wasm32's cap, or the device's share when smaller — an unreported RAM reads as
 * {@link assumedDeviceMemoryBytes} (a phone's conservative size, a desktop's 8 GiB).
 * Rust's `kv_plan::cpu_memory_ceiling`, over the same generated constants.
 */
export function cpuMemoryCeiling(deviceMemoryBytes?: number): number {
  const device = deviceMemoryBytes && deviceMemoryBytes > 0 ? deviceMemoryBytes : assumedDeviceMemoryBytes();
  return Math.min(BFI_CPU_LIMITS.wasm32MemoryBytes, Math.floor(device / BFI_CPU_LIMITS.deviceMemoryShareDivisor));
}

/** Whether a model's memory need fits what the device reports. */
export type DeviceMemoryFit = { fits: true } | { fits: false; availableBytes: number; requiredBytes: number };

/**
 * THE "does this model fit in device memory" comparison for a host that holds its own
 * figures (Studio's ONNX engines state a `minVramMb` per model; the catalog states
 * `requires.*`). An unreported device (`null` / `undefined`) is NOT refused: attempting and
 * surfacing a real error beats blocking on an unknown. Each host words its own message from
 * the returned figures; the comparison itself lives only here.
 */
export function deviceMemoryFit(availableBytes: number | null | undefined, requiredBytes: number): DeviceMemoryFit {
  if (availableBytes === null || availableBytes === undefined) return { fits: true };
  if (availableBytes >= requiredBytes) return { fits: true };
  return { fits: false, availableBytes, requiredBytes };
}

function webGpuFit(model: Pick<LocalCatalogModel, 'requires'> & Partial<Pick<LocalCatalogModel, 'ref'>>, support: LocalDeviceSupport): LocalModelFit {
  if (!support.supported) {
    return { fits: false, reason: 'webgpu_unavailable', ...(support.reason ? { detail: support.reason } : {}) };
  }
  // The engine tried: what it refused outranks what the figures below predict.
  if (model.ref !== undefined && support.gpuRefused?.includes(model.ref)) {
    return { fits: false, reason: 'gpu_refused' };
  }
  if (model.requires.f16 && !support.f16) return { fits: false, reason: 'shader_f16_unavailable' };
  const bindingBytes = support.maxStorageBufferBindingSizeBytes ?? support.maxBufferBytes;
  if (bindingBytes < model.requires.minBufferBytes) return { fits: false, reason: 'buffer_too_small' };
  const { vramBytes } = model.requires;
  const maxBuffer = support.maxBufferSizeBytes;
  if (vramBytes && maxBuffer && vramBytes > maxBuffer * VRAM_PER_MAX_BUFFER) return { fits: false, reason: 'vram_too_small' };
  return { fits: true, backend: 'webgpu' };
}

/** How the CPU backend can hold `model`: Rust's `cpu_memory_bytes` with the KV at its
 *  whole budget (the served context never needs more), under the grantable ceiling. Where the engine can read
 *  a model's experts from disk, {@link placeExperts} decides instead; the row's RAM floor, which is for all
 *  of the weights, does not apply to a model that is read from disk. */
function cpuFit(model: Pick<LocalCatalogModel, 'requires' | 'bytes'> & { ref?: string }, cpu: LocalCpuSupport): LocalModelFit {
  const refused: LocalModelFit = { fits: false, reason: 'memory_insufficient' };
  const { cpu: declared } = model.requires;
  if (!declared || !cpu.supported) return refused;
  // The file's own plan, when the engine read it, outranks every estimate below: its need is
  // the load's admission, and the row's declared floor is the estimate it replaces.
  const report = cpu.fitReports?.[model.ref ?? ''];
  if (report) return reportedCpuFit(report, cpu, refused);
  const experts = cpu.expertSizes?.[model.ref ?? ''];
  const ceiling = cpu.maxMemoryBytes ?? cpuMemoryCeiling(cpu.deviceMemoryBytes);
  const whole = heldWeightBytes(model.bytes, experts) + (cpu.kvBudgetBytes ?? BFI_CPU_LIMITS.cpuKvBudgetBytes) + BFI_CPU_LIMITS.cpuWorkingSetBytes;
  const hasFloor = (cpu.deviceMemoryBytes ?? assumedDeviceMemoryBytes()) >= declared.minDeviceMemoryBytes;
  const fitsWhole = hasFloor && whole <= ceiling;
  const held: LocalModelFit = { fits: true, backend: 'cpu' };
  if (!cpu.pagesExperts || !modelHasExperts(model, cpu.expertSizes)) return fitsWhole ? held : refused;
  const place = placeExperts({ setting: cpu.expertMemory, whole, ceiling, fitsWhole, experts });
  if (place === 'refused') return refused;
  return place === 'memory' ? held : { ...held, readsFromDisk: place === 'disk' ? true : 'unknown' };
}

/** The fit by the engine's header-derived `report` of the model's file: an explicit refusal
 *  (`fits: false`, with its `detail`) stands as one and is never turned into a fit. A loadable
 *  model's need is compared to the memory this host grants the CPU backend (the report's own
 *  budget where the host names none) — unless its experts page from disk, whose over-budget
 *  share the engine hands back under pressure, so its `fits` already sized the placement. The
 *  plan is the CPU backend's — a GPU allocation is judged as it always was, never by this. */
function reportedCpuFit(report: EngineFitReport, cpu: LocalCpuSupport, refused: LocalModelFit): LocalModelFit {
  if (!report.fits) return { ...refused, ...(report.detail ? { detail: report.detail } : {}), engineFit: report };
  const held: LocalModelFit = { fits: true, backend: 'cpu', engineFit: report };
  if (report.experts?.placement === 'disk') return { ...held, readsFromDisk: true };
  const ceiling = cpu.maxMemoryBytes ?? report.budgetBytes;
  return report.needBytes > ceiling ? { ...refused, engineFit: report } : held;
}

/**
 * Why the engine cannot load this row: no GGUF of its family (`requires.architecture`, an
 * adapter's is its base's) loads, or it is an adapter over Mamba or a family with experts; else undefined. The
 * API's own rule (`localEngineRefusal`). Needs no support record, so a listing, a route and
 * a download ask it before any engine starts. `loadable` is the engine's own list, when a host has one.
 */
export function localArchitectureRefusal(
  { requires, source }: Pick<LocalCatalogModel, 'requires'> & Partial<Pick<LocalCatalogModel, 'source'>>,
  loadable?: readonly string[],
): typeof MODEL_ARCHITECTURE_UNSUPPORTED | undefined {
  const format = source && isTenantAdapterRow({ source }) ? 'lora-adapter' : 'gguf';
  return localEngineRefusal({ format, architecture: requires.architecture }, loadable);
}

/** The families a SUPPORTED backend loads: its own list, or the legacy list for engines predating this field. */
const backendArchitectures = (backend: { architectures?: readonly string[] } | undefined): readonly string[] =>
  backend?.architectures ?? LEGACY_GGUF_ARCHITECTURES;

/**
 * The GGUF families THIS device loads: every supported backend's list together. An unsupported
 * backend adds none (it reports an empty list, which says nothing about the other backend), so
 * the answer is empty when the device has no backend at all.
 */
export function deviceArchitectures(support: LocalDeviceSupport): string[] {
  const { webgpu, cpu } = support.backends ?? {};
  return [...new Set([
    ...(support.supported ? backendArchitectures(webgpu) : []),
    ...(cpu?.supported ? backendArchitectures(cpu) : []),
  ])];
}

/** What the fit reads of a row. */
type FittedModel = Pick<LocalCatalogModel, 'requires'> & Partial<Pick<LocalCatalogModel, 'bytes' | 'ref' | 'source'>>;

/** Whether `row` is an adapter over a model in whose file the engine found experts, whatever family it is listed as
 *  ({@link localArchitectureRefusal} judges the family). The engine refuses it: adapters are for dense models. */
function isExpertAdapter({ ref, source }: FittedModel, cpu: LocalCpuSupport | undefined): boolean {
  if (source?.kind !== 'tenant' || !isTenantAdapterRow({ source })) return false;
  const sizes = cpu?.expertSizes;
  const reports = cpu?.fitReports;
  const me = ref ?? '';
  const base = source.baseRef ?? '';
  return Boolean(sizes?.[me] || sizes?.[base] || reports?.[me]?.experts || reports?.[base]?.experts);
}

/** `row` with the family the engine read from its file, where the row names none (an older artifact's). */
function withFileFamily(row: FittedModel, cpu: LocalCpuSupport | undefined): FittedModel {
  const architecture = cpu?.expertSizes?.[row.ref ?? '']?.architecture ?? cpu?.fitReports?.[row.ref ?? '']?.architecture;
  return row.requires.architecture?.trim() || !architecture ? row : { ...row, requires: { ...row.requires, architecture } };
}

export function localModelFit(row: FittedModel, support: LocalDeviceSupport): LocalModelFit {
  const cpu = support.backends?.cpu;
  const model = withFileFamily(row, cpu);
  const refused: LocalModelFit = { fits: false, reason: MODEL_ARCHITECTURE_UNSUPPORTED, detail: model.requires.architecture };
  // With no backend at all the device is what is missing, not the family: that is `webGpuFit`'s answer.
  if ((support.supported || cpu?.supported) && (localArchitectureRefusal(model, deviceArchitectures(support)) || isExpertAdapter(model, cpu))) return refused;
  // Each backend is judged by its OWN list: a family only the CPU loads is placed on the CPU.
  const gpuLoads = !support.supported || !localArchitectureRefusal(model, backendArchitectures(support.backends?.webgpu));
  const gpu = gpuLoads ? webGpuFit(model, support) : refused;
  if (gpu.fits) return gpu;
  if (!model.requires.cpu || !cpu?.supported || localArchitectureRefusal(model, backendArchitectures(cpu))) return gpu;
  // A CPU-capable row the device cannot hold: memory, not the GPU, is what is short.
  return cpuFit({ ...model, bytes: model.bytes ?? 0 }, cpu);
}
