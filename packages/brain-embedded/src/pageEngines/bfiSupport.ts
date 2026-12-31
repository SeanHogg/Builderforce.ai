/**
 * `bfi`'s support record WITHOUT the wasm — for the picker on a device with no Bonsai
 * downloaded yet. Listing the catalog must not start a worker or compile 3.7 MB of wasm
 * just to say "Download (250 MB)", so until a model is in the store the record is built
 * from what the page itself can read: the WebGPU adapter (no device), WebAssembly SIMD
 * (the default artifact needs it to instantiate at all), and the CPU planning constants
 * Rust generates (`BFI_CPU_LIMITS`, `cpuMemoryCeiling`). Once a model is downloaded the
 * engine's own `BfiEngine.support()` answers.
 */
import { LOADABLE_GGUF_ARCHITECTURES } from '@builderforce/model-artifact';
import {
  BFI_CPU_LIMITS,
  cpuMemoryCeiling,
  localCatalogFor,
  type ExpertSizes,
  type LocalBackend,
  type LocalCpuSupport,
  type LocalDeviceSupport,
} from '@seanhogg/builderforce-local-inference';
import { detectWasmSimd, probeDeviceMemoryBytes } from '@seanhogg/builderforce-memory-engine/device';
import { reportPageEngineFailure } from './engineFailure';
import type { HfModelStore } from './hfModelStore';
import { webGpuSupport } from './webgpu';

/** THE record for "this host cannot run `bfi` at all" (its wasm, its worker or its
 *  support read failed — the reason is reported where it happened). */
export const BFI_UNSUPPORTED: LocalDeviceSupport = { supported: false, reason: 'bfi_unavailable', f16: false, maxBufferBytes: 0 };

/** The models among `refs` the store holds. A failed lookup is reported and reads as "not
 *  downloaded", so one unreadable model never hides the others. */
export async function downloadedRefs(store: Pick<HfModelStore, 'status'>, refs: readonly string[]): Promise<ReadonlySet<string>> {
  const states = await Promise.all(
    refs.map((ref) =>
      store.status(ref).catch((e: unknown) => {
        reportPageEngineFailure('bfi', 'cache_lookup', e);
        return 'absent' as const;
      }),
    ),
  );
  return new Set(refs.filter((_, i) => states[i] === 'ready'));
}

/** Whether the store holds any Bonsai model — the one check that decides whether the
 *  wasm (or its worker) is needed yet. */
export async function anyBfiModelDownloaded(store: Pick<HfModelStore, 'status'>): Promise<boolean> {
  return (await downloadedRefs(store, localCatalogFor('bfi').map((row) => row.ref))).size > 0;
}

/** `support` naming the models the GPU refused beside those it already names; unchanged when there are none. */
export function withGpuRefused(support: LocalDeviceSupport, refs: Iterable<string>): LocalDeviceSupport {
  const all = new Set([...(support.gpuRefused ?? []), ...refs]);
  return all.size > 0 ? { ...support, gpuRefused: [...all] } : support;
}

/**
 * `s` with the machine's RAM. The wasm reports the RAM it can read (`navigator.deviceMemory`) and otherwise plans for the
 * conservative phone size; the host knows better: its own RAM (`os.totalmem`), or whether an unreported device is a
 * desktop (`cpuMemoryCeiling`).
 */
export function withDeviceMemory(s: LocalDeviceSupport, deviceMemoryBytes?: number): LocalDeviceSupport {
  const cpu = s.backends?.cpu;
  if (!cpu || cpu.deviceMemoryBytes !== undefined) return s;
  const known = { ...cpu, ...(deviceMemoryBytes !== undefined ? { deviceMemoryBytes } : {}), maxMemoryBytes: cpuMemoryCeiling(deviceMemoryBytes) };
  return { ...s, backends: { ...s.backends, cpu: known } };
}

/**
 * The record of a NATIVE engine, which is given the model file's path and so can read experts from disk. The wasm has only
 * a stream: its record never gets this. An engine that lists no families is from before mixture-of-experts models. One
 * that lists some and cannot page yet lists no such family either, so the fit refuses those models by family.
 * `sizesOf`, asked only for such an engine, answers what the experts of the downloaded models take. `expertMemory` is the
 * person's setting for them.
 */
export async function withExpertPaging(
  s: LocalDeviceSupport,
  sizesOf?: () => Promise<Readonly<Record<string, ExpertSizes>>>,
  expertMemory?: LocalCpuSupport['expertMemory'],
): Promise<LocalDeviceSupport> {
  const cpu = s.backends?.cpu;
  if (!cpu?.supported || !cpu.architectures) return s;
  const expertSizes = await sizesOf?.();
  const known = { ...(expertSizes ? { expertSizes } : {}), ...(expertMemory !== undefined ? { expertMemory } : {}) };
  return { ...s, backends: { ...s.backends, cpu: { ...cpu, pagesExperts: true, ...known } } };
}

/** `support` restricted to the backends a host RUNS `bfi` on: any other backend reads as
 *  unsupported. Applied to the probe and the chat only — what this host may SERVE. */
export function restrictBackends(s: LocalDeviceSupport, backends: readonly LocalBackend[]): LocalDeviceSupport {
  const gpu = backends.includes('webgpu');
  const out: LocalDeviceSupport = gpu ? { ...s } : { ...s, supported: false, reason: 'webgpu_not_used_here' };
  const { cpu, webgpu } = s.backends ?? {};
  out.backends = {
    ...(webgpu ? { webgpu: gpu ? webgpu : { ...webgpu, supported: false, reason: 'webgpu_not_used_here' } } : {}),
    ...(cpu && backends.includes('cpu') ? { cpu } : {}),
  };
  return out;
}

/**
 * The PICKER's record where `bfi`'s backends are split across two places — the editor's
 * webview runs WebGPU, the extension host's worker runs the CPU: this host's own record
 * for the backends it runs, the peer's for the rest. So a model that only fits the CPU is
 * offered for download here and served there. Without a peer it is
 * {@link restrictBackends}.
 */
export function withPeerBackends(
  own: LocalDeviceSupport,
  backends: readonly LocalBackend[],
  peer: LocalDeviceSupport | undefined,
): LocalDeviceSupport {
  const local = restrictBackends(own, backends);
  if (!peer) return local;
  const top = backends.includes('webgpu') ? local : { ...local, ...topLevel(peer) };
  return {
    // A peer that is preferred for the GPU (the editor's native engine) names what it refused there.
    ...withGpuRefused(top, peer.gpuRefused ?? []),
    backends: {
      ...(backends.includes('webgpu') ? pick(local, 'webgpu') : pick(peer, 'webgpu')),
      ...(backends.includes('cpu') ? pick(local, 'cpu') : pick(peer, 'cpu')),
    },
  };
}

/** The WebGPU adapter fields of a record (its top level). */
function topLevel(s: LocalDeviceSupport): Omit<LocalDeviceSupport, 'backends'> {
  const { backends: _backends, ...rest } = s;
  return rest;
}

function pick<K extends LocalBackend>(s: LocalDeviceSupport, key: K): Pick<NonNullable<LocalDeviceSupport['backends']>, K> {
  const value = s.backends?.[key];
  return (value ? { [key]: value } : {}) as Pick<NonNullable<LocalDeviceSupport['backends']>, K>;
}

/** The support record `BfiEngine.support()` would give, read without the engine. */
export async function bfiSupportWithoutWasm(deviceMemoryBytes = probeDeviceMemoryBytes()): Promise<LocalDeviceSupport> {
  const simd = detectWasmSimd();
  const gpu = await webGpuSupport();
  const webgpu = simd ? gpu : { ...gpu, supported: false, reason: 'wasm_simd_unavailable' };
  return {
    ...webgpu,
    backends: {
      webgpu: {
        supported: webgpu.supported,
        ...(webgpu.reason ? { reason: webgpu.reason } : {}),
        maxBufferBytes: webgpu.maxBufferBytes,
        maxStorageBufferBindingSizeBytes: webgpu.maxStorageBufferBindingSizeBytes ?? 0,
        f16: webgpu.f16,
      },
      cpu: {
        supported: simd,
        // This probe describes the bundled WASM, whose CPU loader has a known family list.
        // Omitting it would identify this as an older engine with only Qwen3 support.
        architectures: simd ? LOADABLE_GGUF_ARCHITECTURES : [],
        simd,
        threads: 1,
        kvBudgetBytes: BFI_CPU_LIMITS.cpuKvBudgetBytes,
        maxMemoryBytes: cpuMemoryCeiling(deviceMemoryBytes),
        ...(deviceMemoryBytes ? { deviceMemoryBytes } : {}),
      },
    },
  };
}
