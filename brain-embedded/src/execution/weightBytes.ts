/**
 * Model-footprint arithmetic the execution layer shares: the KV quantization planner
 * (`kvcache/quant.ts`) and the adaptive controller (`adaptive/controller.ts`) both reason
 * over bytes per parameter, so it is spelled once here.
 */

/** Bytes per parameter by quantization bucket. */
export function bytesPerParam(quantization: string): number {
  switch (quantization) {
    case 'q4':
      return 0.5;
    case 'q5':
      return 0.625;
    case 'q8':
      return 1;
    case 'fp16':
      return 2;
    default:
      return 0.5;
  }
}

/**
 * Estimated weight footprint for a model, in bytes. `paramsB` is billions of parameters;
 * headroom (default 20%) covers KV and activations so an admission does not under-count.
 */
export function estimateWeightBytes(paramsB: number, quantization: string, headroom = 1.2): number {
  const params = Number.isFinite(paramsB) && paramsB > 0 ? paramsB : 0;
  return Math.round(params * 1e9 * bytesPerParam(quantization) * Math.max(1, headroom));
}
