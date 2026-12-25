/**
 * Compute use of ONE on-device model request (pipeline-bench §7, criterion 7): which device served it, how much of the model
 * was offloaded, the GPU's busy share of the request's wall time, peak memory, and prefill / decode speed. The on-device engine
 * (bfi) sends it as `usage.compute` on a chat response; `bfi ps` reports the same object per loaded model.
 *
 * {@link parseComputeUse} is the ONE parser, used by every transport that reads a local model's usage (the Brain's shared
 * streamer for the VSIX, desktop and browser engines; `gatewayModelTransport` for the on-prem bfi leg). It lives beside the
 * `ModelCompletion` contract it fills, so no transport needs a second dependency to read it.
 *
 * `null` (or an absent field) always means NOT MEASURED, never 0: the parser validates each field, drops a wrong type or a
 * non-finite number to `null`, clamps the busy share to [0, 1] and never invents a value. PURE; never throws.
 */

export type ComputeDevice = "gpu" | "cpu";

export interface ComputeUse {
  /** The device that served the request. */
  device: ComputeDevice | null;
  /** The GPU adapter's name, when the engine reports one (never carried on a span: spans are numbers only). */
  adapter: string | null;
  /** GPU busy time during the request, in ms. */
  gpuBusyMs: number | null;
  /** GPU busy time ÷ the request's wall time, in [0, 1]. */
  gpuBusyShare: number | null;
  /** Model layers offloaded to the GPU, out of {@link layersTotal}. */
  layersOffloaded: number | null;
  layersTotal: number | null;
  peakVramBytes: number | null;
  peakRamBytes: number | null;
  prefillTokensPerSec: number | null;
  decodeTokensPerSec: number | null;
}

/** The numeric fields, in report order (the adapter and device are not numbers). */
export const COMPUTE_NUMERIC_FIELDS = [
  "gpuBusyShare", "gpuBusyMs", "layersOffloaded", "layersTotal", "peakVramBytes", "peakRamBytes", "prefillTokensPerSec", "decodeTokensPerSec",
] as const satisfies readonly (keyof ComputeUse)[];
export type ComputeNumericField = (typeof COMPUTE_NUMERIC_FIELDS)[number];

/** The longest adapter name kept; a longer one is not a name. */
const ADAPTER_MAX = 200;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** A finite, non-negative number; null otherwise. */
const amount = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
/** A non-negative integer count; null otherwise. */
const layers = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
/** A finite share, clamped to [0, 1]; null when it is not a finite number. */
const share = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
/**
 * One numeric field as it is READ BACK from a persisted counter: the write-side rule, strictly. Unlike the parser's clamping
 * {@link share}, an out-of-range busy share is not a measurement, so it is `null` (unmeasured), never clamped.
 */
export function readComputeNumber(field: ComputeNumericField, v: unknown): number | null {
  if (field === "gpuBusyShare") return typeof v === "number" && v >= 0 && v <= 1 ? v : null;
  if (field === "layersOffloaded" || field === "layersTotal") return layers(v);
  return amount(v);
}
/** More layers offloaded than the model has is not a measurement of this model (false when either count is unmeasured). */
export const offloadedExceedsTotal = (offloaded: number | null, total: number | null): boolean =>
  offloaded !== null && total !== null && offloaded > total;
const device = (v: unknown): ComputeDevice | null => (v === "gpu" || v === "cpu" ? v : null);
const adapter = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const name = v.trim();
  return name.length > 0 && name.length <= ADAPTER_MAX ? name : null;
};

/**
 * The compute use an engine reported, or `undefined` when there is none: not an object, or an object in which nothing was
 * measured (every field absent, null or invalid). A field that does not hold is `null`.
 */
export function parseComputeUse(raw: unknown): ComputeUse | undefined {
  if (!isRecord(raw)) return undefined;
  const total = layers(raw.layersTotal);
  const offloaded = layers(raw.layersOffloaded);
  const use: ComputeUse = {
    device: device(raw.device),
    adapter: adapter(raw.adapter),
    gpuBusyMs: amount(raw.gpuBusyMs),
    gpuBusyShare: share(raw.gpuBusyShare),
    layersOffloaded: offloadedExceedsTotal(offloaded, total) ? null : offloaded,
    layersTotal: total,
    peakVramBytes: amount(raw.peakVramBytes),
    peakRamBytes: amount(raw.peakRamBytes),
    prefillTokensPerSec: amount(raw.prefillTokensPerSec),
    decodeTokensPerSec: amount(raw.decodeTokensPerSec),
  };
  return Object.values(use).some((v) => v !== null) ? use : undefined;
}

/** The compute use inside a chat response's raw `usage` object (`usage.compute`), parsed; `undefined` when there is none. */
export function computeUseOfUsage(usage: unknown): ComputeUse | undefined {
  return isRecord(usage) ? parseComputeUse(usage.compute) : undefined;
}
