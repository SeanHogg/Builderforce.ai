"use strict";Object.defineProperty(exports, "__esModule", {value: true}); function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }// src/engine/device-router.ts





var _device = require('@seanhogg/builderforce-memory-engine/device');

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
  const probe = await _device.probeWebNn.call(void 0, );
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
  const probe = await _device.probeWebGpuAdapter.call(void 0, );
  if (!probe.supported || !probe.adapter) return null;
  try {
    const device = await _device.requestWebGpuDevice.call(void 0, probe.adapter, STUDIO_LIMIT_CAPS);
    _device.watchDeviceLoss.call(void 0, device, (info) => {
      console.warn("[device-router] WebGPU device lost:", info.message || info.reason);
      _optionalChain([opts, 'access', _ => _.onDeviceLost, 'optionalCall', _2 => _2(info)]);
    });
    return { kind: "webgpu", gpuDevice: device, label: probe.label || "WebGPU device", approxMemoryMb: null };
  } catch (e) {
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





exports.probeDevice = probeDevice; exports.hasWebGpu = _device.hasWebGpu; exports.watchDeviceLoss = _device.watchDeviceLoss;
//# sourceMappingURL=chunk-J7SXTSFI.cjs.map