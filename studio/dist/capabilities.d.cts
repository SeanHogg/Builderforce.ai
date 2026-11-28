import { A as ActiveDevice, c as DeviceTarget } from './types-CZ7bJ5bT.cjs';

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

interface ProbedDevice {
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
 * Synchronous WebGPU-availability check. Returns true when the browser exposes
 * `navigator.gpu` — does NOT request an adapter, so it's safe to call during
 * render. Consumers that need the actual device should `await probeDevice('webgpu')`.
 */
declare function hasWebGPUSupport(): boolean;
/** Options for {@link probeDevice}. */
interface ProbeOptions {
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
declare function probeDevice(target?: DeviceTarget, opts?: ProbeOptions): Promise<ProbedDevice | null>;
/**
 * Attach a `GPUDevice.lost` handler. Exported so consumers that acquire a device
 * some other way (or want to re-arm after re-probing) share ONE loss-handling
 * decision instead of re-implementing the `reason === 'destroyed'` filter.
 */
declare function watchDeviceLoss(device: GPUDevice, onLost: (info: GPUDeviceLostInfo) => void): void;

export { type ProbeOptions, type ProbedDevice, hasWebGPUSupport, probeDevice, watchDeviceLoss };
