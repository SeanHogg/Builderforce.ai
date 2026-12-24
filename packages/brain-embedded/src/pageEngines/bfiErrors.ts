/**
 * How the `bfi` engine's failures are told to the shim — split out of `bfiEngine.ts`.
 * `bfi-web` rejects with `<code>: <detail>`; the codes that are not a 500 map to a status.
 */
import { TENANT_ADAPTER_ARCHITECTURE_MISMATCH, TENANT_ADAPTER_BASE_MISSING } from '@seanhogg/builderforce-local-inference';
import { PageEngineError, errorMessage } from './types';

const BFI_STATUS: Readonly<Record<string, number>> = {
  webgpu_unavailable: 503,
  cpu_memory_exceeded: 503,
  context_exceeded: 413,
  invalid_request: 400,
  // A tenant LoRA adapter the engine (`adapter_refused:`) or the store refused: the request
  // names a model that cannot be served as asked. A missing base is a download away: 503.
  adapter_refused: 422,
  [TENANT_ADAPTER_ARCHITECTURE_MISMATCH]: 422,
  adapter_config_invalid: 422,
  [TENANT_ADAPTER_BASE_MISSING]: 503,
};

/** A GPU weight allocation refusal during load. The CPU may still serve the model. */
const GPU_LOAD_OOM = /^load_failed:.*(gpu allocation failed|out of memory)/i;

export function isGpuLoadOutOfMemory(e: unknown): boolean {
  return GPU_LOAD_OOM.test(errorMessage(e));
}

export function bfiError(e: unknown): unknown {
  if (e instanceof PageEngineError) return e;
  const message = errorMessage(e);
  const code = /^([a-z_]+):/.exec(message)?.[1];
  return code && BFI_STATUS[code] ? new PageEngineError(BFI_STATUS[code], code, message) : e;
}

/** The refusal a trap ends a turn with — its message carries the code the chat's error
 *  banner localizes (`chatErrorAction`). */
export const crashError = (e: unknown): PageEngineError =>
  new PageEngineError(503, 'bfi_engine_crashed', `bfi_engine_crashed: ${errorMessage(e)}`);
