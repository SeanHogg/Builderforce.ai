/**
 * Numeric dtypes supported by the V0 tensor library. Float32 covers all
 * activation paths; int32/int64 are needed for embedding indices and shape
 * tensors. No float16/bfloat16 here — quantized weights live in @webdit/shared
 * and are dequantized to float32 before being wrapped in tensors.
 */

export type DType = "float32" | "int32" | "int64";

export type AnyTypedArray = Float32Array | Int32Array | BigInt64Array;

export function newTypedArray(dtype: DType, length: number): AnyTypedArray {
  switch (dtype) {
    case "float32":
      return new Float32Array(length);
    case "int32":
      return new Int32Array(length);
    case "int64":
      return new BigInt64Array(length);
  }
}
