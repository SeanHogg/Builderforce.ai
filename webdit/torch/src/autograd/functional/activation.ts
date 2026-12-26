import { UnsupportedOpError } from "../../backend/backend";
import type { DeviceTensor } from "../device-tensor";
import { backendOf, record } from "../record";

/** Pointwise activations and the last-dim softmax family, with grad rules. */

export function relu(x: DeviceTensor): DeviceTensor {
  const be = backendOf("relu", x);
  return record("relu", be.unary("relu", x.handle), [x], (gy) => [be.binary("relu_backward", x.handle, gy)]);
}

/** GELU: `"tanh"` (default here) is PyTorch's `approximate="tanh"`; `"none"` is the exact erf form, PyTorch's default. */
export function gelu(x: DeviceTensor, approximate: "tanh" | "none" = "tanh"): DeviceTensor {
  const be = backendOf("gelu", x);
  const [fwd, bwd] = approximate === "none" ? (["gelu_erf", "gelu_erf_backward"] as const) : (["gelu", "gelu_backward"] as const);
  return record("gelu", be.unary(fwd, x.handle), [x], (gy) => [be.binary(bwd, x.handle, gy)]);
}

export function exp(x: DeviceTensor): DeviceTensor {
  const be = backendOf("exp", x);
  const out = be.unary("exp", x.handle);
  const y = be.reshape(out, x.shape);
  return record("exp", out, [x], (gy) => [be.binary("mul", gy, y)], [y], []);
}

export function log(x: DeviceTensor): DeviceTensor {
  const be = backendOf("log", x);
  return record("log", be.unary("log", x.handle), [x], (gy) => [be.binary("div", gy, x.handle)]);
}

function lastAxis(op: string, x: DeviceTensor, dim: number): void {
  const d = dim < 0 ? dim + x.ndim : dim;
  if (d !== x.ndim - 1) {
    throw new UnsupportedOpError(op, `only the last dim is supported (got dim=${dim} for a ${x.ndim}D tensor); transpose first`);
  }
}

/** Each op's kernels: the forward pass, and the grad rule, which reads the op's own output. */
const SOFTMAX_KERNELS = {
  softmax: ["softmax", "softmaxBackward"],
  log_softmax: ["logSoftmax", "logSoftmaxBackward"],
} as const;

function softmaxFamily(op: keyof typeof SOFTMAX_KERNELS, x: DeviceTensor, dim: number): DeviceTensor {
  lastAxis(op, x, dim);
  const be = backendOf(op, x);
  const [forward, backward] = SOFTMAX_KERNELS[op];
  const out = be[forward](x.handle);
  const y = be.reshape(out, x.shape);
  return record(op, out, [x], (gy) => [be[backward](y, gy)], [y], []);
}

export const softmax = (x: DeviceTensor, dim = -1): DeviceTensor => softmaxFamily("softmax", x, dim);

export const logSoftmax = (x: DeviceTensor, dim = -1): DeviceTensor => softmaxFamily("log_softmax", x, dim);
