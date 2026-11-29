/**
 * What this page's WebGPU adapter offers, read WITHOUT creating a device — the support
 * record `localModelFit` checks a catalog model against. The WebLLM engine and the model
 * store's picker rows read it; `bfi` answers the same record itself
 * (`BfiEngine.support()`).
 *
 * The probe itself — the adapter request, its bound, its failure reasons — is the memory
 * engine's (`@seanhogg/builderforce-memory-engine/device`); this file only maps its answer
 * to the `LocalDeviceSupport` record and reports a failed request.
 */

import type { LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import {
  WEBGPU_ADAPTER_TIMEOUT_MS,
  probeWebGpuAdapter,
  type GpuLike,
  type WebGpuAdapterProbe,
} from '@seanhogg/builderforce-memory-engine/device';
import { reportPageEngineFailure } from './engineFailure';

export { WEBGPU_ADAPTER_TIMEOUT_MS };

const supportOf = (probe: WebGpuAdapterProbe): LocalDeviceSupport => ({
  contractVersion: 2,
  supported: probe.supported,
  ...(probe.supported ? {} : { reason: probe.reason }),
  f16: probe.f16,
  maxBufferBytes: probe.maxBufferSizeBytes,
  maxBufferSizeBytes: probe.maxBufferSizeBytes,
  maxStorageBufferBindingSizeBytes: probe.maxStorageBufferBindingSizeBytes,
  requestedPowerPreference: probe.powerPreference,
});

/** The adapter's support record. Never throws, never hangs: no WebGPU — or an adapter
 *  request that did not settle within {@link WEBGPU_ADAPTER_TIMEOUT_MS} — reads as
 *  unsupported, with the reason recorded. `gpu` defaults to this page's `navigator.gpu`. */
export async function webGpuSupport(gpu?: GpuLike | null, timeoutMs: number = WEBGPU_ADAPTER_TIMEOUT_MS): Promise<LocalDeviceSupport> {
  const probe = await probeWebGpuAdapter({ timeoutMs, ...(gpu !== undefined ? { gpu } : {}) });
  if (probe.error !== undefined) reportPageEngineFailure('webllm', 'support', probe.error);
  return supportOf(probe);
}
