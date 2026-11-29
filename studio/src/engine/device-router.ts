/**
 * Device router — the canonical place to ask "can this browser run the studio?"
 *
 * Also published on its own as `@seanhogg/builderforce-studio/capabilities`.
 * This module holds nothing but capability probes and types, whereas the package
 * barrel statically imports `onnxruntime-web` and `@huggingface/transformers` —
 * so a consumer that only wants `hasWebGPUSupport()` (a two-line check for
 * `navigator.gpu`) must import it from the subpath. Reaching it through the
 * barrel pulls ~3 MB of runtime JS and ~47 MB of `.wasm` into the eager bundle
 * for a feature detect.
 *
 * Probes WebNN → WebGPU → CPU and returns the first path that initialises with
 * an actual usable device. The studio's React panel and engine both call this;
 * consumers never compute `hasWebGPU` themselves (DRY: shared decision lives
 * here, not in prop-drilled booleans).
 *
 * Returning `null` from `probeDevice` is the package's signal that the host
 * environment cannot run the studio at all — the StudioPanel renders an
 * unsupported state and the engine refuses to construct.
 */

import {
  probeWebGpuAdapter,
  probeWebNn,
  requestWebGpuDevice,
  watchDeviceLoss,
} from '@seanhogg/builderforce-memory-engine/device';
import type { ActiveDevice, DeviceTarget } from '../types';

export interface ProbedDevice {
  kind: ActiveDevice;
  /** Present when kind === 'webgpu'. Owned by the studio engine after probe. */
  gpuDevice?: GPUDevice;
  /** Present when kind === 'webnn'. Same lifetime ownership. */
  mlContext?: unknown;
  /** Human-readable label for telemetry / UI ("NVIDIA GeForce RTX 4090", "Snapdragon X NPU", etc.). */
  label: string;
  /** Best-effort VRAM / unified-memory headroom in MB, or null when not exposed. */
  approxMemoryMb: number | null;
}

/**
 * Synchronous WebGPU-availability check — the memory engine's ONE `hasWebGpu`. Does NOT
 * request an adapter, so it is safe to call during render. Consumers that need the
 * actual device should `await probeDevice('webgpu')`.
 */
export { hasWebGpu as hasWebGPUSupport, watchDeviceLoss } from '@seanhogg/builderforce-memory-engine/device';

/** Options for {@link probeDevice}. */
export interface ProbeOptions {
  /**
   * Called when an acquired WebGPU device is lost (driver reset, tab suspension,
   * GPU crash). The single hook for context-loss recovery: a consumer typically
   * re-runs `probeDevice` and rebuilds its pipelines. Not fired on an explicit
   * `device.destroy()` (reason === 'destroyed').
   */
  onDeviceLost?: (info: GPUDeviceLostInfo) => void;
}

/**
 * Probe in priority order. Pass an explicit `target` to force one path
 * (useful for tests and for the StudioPanel's "force CPU" advanced toggle).
 *
 * Returns null when nothing is reachable. The package's downstream code
 * checks this and renders / throws an unsupported state.
 */
export async function probeDevice(
  target: DeviceTarget = 'auto',
  opts: ProbeOptions = {},
): Promise<ProbedDevice | null> {
  const order: ActiveDevice[] =
    target === 'auto'
      ? ['webnn', 'webgpu', 'cpu']
      : target === 'cpu'
        ? ['cpu']
        : target === 'webgpu'
          ? ['webgpu']
          : ['webnn'];

  for (const candidate of order) {
    const probed = await probeOne(candidate, opts);
    if (probed) return probed;
  }
  return null;
}

async function probeOne(kind: ActiveDevice, opts: ProbeOptions): Promise<ProbedDevice | null> {
  if (kind === 'webnn') return probeWebNN();
  if (kind === 'webgpu') return probeWebGPU(opts);
  return probeCpu();
}

async function probeWebNN(): Promise<ProbedDevice | null> {
  const probe = await probeWebNn();
  if (!probe.supported || !probe.deviceType) return null;
  return {
    kind: 'webnn',
    mlContext: probe.context,
    label: `WebNN (${probe.deviceType.toUpperCase()})`,
    approxMemoryMb: null,
  };
}

/** WebGPU buffers above 2 GiB are not worth requesting; clamp to the adapter's own limit below that. */
const STUDIO_LIMIT_CAPS = { maxBufferSize: 2_147_483_648, maxStorageBufferBindingSize: 2_147_483_648 } as const;

async function probeWebGPU(opts: ProbeOptions): Promise<ProbedDevice | null> {
  const probe = await probeWebGpuAdapter();
  if (!probe.supported || !probe.adapter) return null;

  try {
    const device = await requestWebGpuDevice<GPUDevice>(probe.adapter, STUDIO_LIMIT_CAPS);

    // Context-loss recovery: surface a lost device to the consumer (which
    // re-probes + rebuilds). Without this the studio silently breaks after a
    // GPU reset. Default handler warns so a loss is never wholly silent.
    watchDeviceLoss(device, (info) => {
      console.warn('[device-router] WebGPU device lost:', info.message || info.reason);
      opts.onDeviceLost?.(info as GPUDeviceLostInfo);
    });

    // approxMemoryMb stays `null` for WebGPU on purpose: the API doesn't
    // expose real VRAM. The previous estimate used `adapter.limits.maxBufferSize`
    // which is a SPEC LIMIT (2 GB default), not memory — it was falsely
    // blocking 16GB GPUs as "insufficient." `null` is honest.
    return { kind: 'webgpu', gpuDevice: device, label: probe.label || 'WebGPU device', approxMemoryMb: null };
  } catch {
    return null;
  }
}

function probeCpu(): ProbedDevice {
  return {
    kind: 'cpu',
    label: 'CPU (WASM SIMD)',
    approxMemoryMb: null,
  };
}
