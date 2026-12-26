/**
 * How the `bfi` engine's failures are told to the shim — split out of `bfiEngine.ts`.
 * `bfi-web` rejects with `<code>: <detail>`; the codes that are not a 500 map to a status.
 */
import { MODEL_ARCHITECTURE_UNSUPPORTED } from '@builderforce/model-artifact';
import { TENANT_ADAPTER_ARCHITECTURE_MISMATCH, TENANT_ADAPTER_BASE_MISSING } from '@seanhogg/builderforce-local-inference';
import { PageEngineError, errorMessage } from './types';

const BFI_STATUS: Readonly<Record<string, number>> = {
  webgpu_unavailable: 503,
  gpu_out_of_memory: 503,
  gpu_buffer_limit: 503,
  cpu_memory_exceeded: 503,
  context_exceeded: 413,
  invalid_request: 400,
  // The model's own chat template refused the conversation ("roles must alternate"); the message is the template's text.
  prompt_refused: 400,
  // A tenant LoRA adapter the engine (`adapter_refused:`) or the store refused: the request
  // names a model that cannot be served as asked. A missing base is a download away: 503.
  adapter_refused: 422,
  [TENANT_ADAPTER_ARCHITECTURE_MISMATCH]: 422,
  adapter_config_invalid: 422,
  [TENANT_ADAPTER_BASE_MISSING]: 503,
};

/** A GPU weight allocation refusal during load. */
const GPU_LOAD_OOM = /^(gpu_out_of_memory:|load_failed:.*(gpu allocation failed|out of memory))/i;
/** Whether the GPU had no memory for the model's weights just now. THE one place that tells. */
export const isGpuLoadOutOfMemory = (e: unknown): boolean => GPU_LOAD_OOM.test(errorMessage(e));

/** A failed GPU load under a code the chat words: an older engine's `load_failed: … out of memory` gets the newer code. */
export const gpuLoadError = (e: unknown): unknown =>
  isGpuLoadOutOfMemory(e) && bfiErrorCode(e) !== 'gpu_out_of_memory'
    ? new PageEngineError(503, 'gpu_out_of_memory', `gpu_out_of_memory: ${errorMessage(e)}`)
    : e;

/** The code an engine error starts with (`<code>: <detail>`). */
export const bfiErrorCode = (e: unknown): string | undefined => /^([a-z_]+):/.exec(errorMessage(e))?.[1];

export function bfiError(e: unknown): unknown {
  if (e instanceof PageEngineError) return e;
  const message = errorMessage(e);
  // Under a code of its own: a cloud provider may word a refusal of a request `unsupported_type` too.
  const code = bfiErrorCode(e);
  if (code === 'unsupported_type') return new PageEngineError(503, 'bfi_unsupported_type', `bfi_unsupported_type: ${message}`);
  return code && BFI_STATUS[code] ? new PageEngineError(BFI_STATUS[code], code, message) : e;
}

/** The refusal of a model this device cannot hold. When it needed a GPU that went away, the code
 *  is `gpu_lost` and the message says why the GPU is gone; a family the engine cannot load keeps its
 *  own code (the chat's banner localizes both). `refusal` is what the GPU said when it refused this
 *  model a turn ago: the message repeats it, so the banner words this turn as it worded that one. */
export const unfitError = (reason: string, lostGpu?: string, refusal?: string): PageEngineError => {
  if (lostGpu !== undefined) return new PageEngineError(503, 'gpu_lost', `gpu_lost: ${lostGpu}`);
  if (reason === MODEL_ARCHITECTURE_UNSUPPORTED) return new PageEngineError(503, reason, reason);
  return new PageEngineError(503, 'model_unfit', refusal ?? reason);
};

/** The refusal a trap ends a turn with — its message carries the code the chat's error
 *  banner localizes (`chatErrorAction`). */
export const crashError = (e: unknown): PageEngineError =>
  new PageEngineError(503, 'bfi_engine_crashed', `bfi_engine_crashed: ${errorMessage(e)}`);
