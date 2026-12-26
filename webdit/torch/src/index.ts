export { Tensor, materialize } from "./tensor";
export type { DType, AnyTypedArray } from "./dtype";
export type { Shape } from "./shape";
export {
  zeros,
  ones,
  full,
  arange,
  fromArray,
  fromIntArray,
  randn,
  rand,
  eye,
  tensorOf,
  seededUniform,
  seededGaussian,
} from "./creation";
export {
  contiguousStrides,
  productOf,
  shapesEqual,
  broadcastShape,
  broadcastStrides,
  normalizeAxis,
  normalizeAxes,
} from "./shape";
export * from "./ops";
export * as nn from "./nn";
// The training engine lives on its own subpaths — `@webdit/torch/autograd`,
// `/webgpu`, `/kernels` — so inference consumers of this entry bundle none of it.
