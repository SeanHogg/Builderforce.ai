/**
 * Model-footprint arithmetic, spelled ONCE (beside `fit.ts`, which sizes the same weights
 * against a device): bytes per parameter by quantization bucket and the estimated weight
 * footprint. Consumers — brain-embedded's KV quantization planner and adaptive controller,
 * the webcontainers residency estimates — import it from here.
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
    // GGUF's `Q8_0`: 32 values of 8 bits and their 16-bit scale.
    case 'q8_0':
      return 34 / 32;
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
