// src/engine/device-router.ts
import {
  probeWebGpuAdapter,
  probeWebNn,
  requestWebGpuDevice,
  watchDeviceLoss
} from "@seanhogg/builderforce-memory-engine/device";
import { hasWebGpu, watchDeviceLoss as watchDeviceLoss2 } from "@seanhogg/builderforce-memory-engine/device";
async function probeDevice(target = "auto", opts = {}) {
  const order = target === "auto" ? ["webnn", "webgpu", "cpu"] : target === "cpu" ? ["cpu"] : target === "webgpu" ? ["webgpu"] : ["webnn"];
  for (const candidate of order) {
    const probed = await probeOne(candidate, opts);
    if (probed) return probed;
  }
  return null;
}
async function probeOne(kind, opts) {
  if (kind === "webnn") return probeWebNN();
  if (kind === "webgpu") return probeWebGPU(opts);
  return probeCpu();
}
async function probeWebNN() {
  const probe = await probeWebNn();
  if (!probe.supported || !probe.deviceType) return null;
  return {
    kind: "webnn",
    mlContext: probe.context,
    label: `WebNN (${probe.deviceType.toUpperCase()})`,
    approxMemoryMb: null
  };
}
var STUDIO_LIMIT_CAPS = { maxBufferSize: 2147483648, maxStorageBufferBindingSize: 2147483648 };
async function probeWebGPU(opts) {
  const probe = await probeWebGpuAdapter();
  if (!probe.supported || !probe.adapter) return null;
  try {
    const device = await requestWebGpuDevice(probe.adapter, STUDIO_LIMIT_CAPS);
    watchDeviceLoss(device, (info) => {
      console.warn("[device-router] WebGPU device lost:", info.message || info.reason);
      opts.onDeviceLost?.(info);
    });
    return { kind: "webgpu", gpuDevice: device, label: probe.label || "WebGPU device", approxMemoryMb: null };
  } catch {
    return null;
  }
}
function probeCpu() {
  return {
    kind: "cpu",
    label: "CPU (WASM SIMD)",
    approxMemoryMb: null
  };
}

export {
  probeDevice,
  hasWebGpu,
  watchDeviceLoss2 as watchDeviceLoss
};
//# sourceMappingURL=chunk-5FM7KAP7.mjs.map