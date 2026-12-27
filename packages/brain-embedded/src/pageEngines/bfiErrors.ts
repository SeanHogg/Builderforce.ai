/**
 * How the `bfi` engine's failures are told to the shim — split out of `bfiEngine.ts`.
 * `bfi-web` rejects with `<code>: <detail>`; the codes that are not a 500 map to a status.
 */
import { MODEL_ARCHITECTURE_UNSUPPORTED } from '@builderforce/model-artifact';
import { TENANT_ADAPTER_ARCHITECTURE_MISMATCH, TENANT_ADAPTER_BASE_MISSING } from '@seanhogg/builderforce-local-inference';
import { MODEL_UNFIT, type LocalEngineFailureCode } from '../localEngineFailure';
import { PageEngineError, errorMessage } from './types';

const BFI_STATUS: Readonly<Record<string, number>> = {
  webgpu_unavailable: 503,
  gpu_unavailable: 503,
  no_gpu: 503,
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
  // Only `embed()` refuses with this: the file loads and chats, but gives no usable vectors. Its callers log it
  // (the knowledge index then searches without vectors), so the chat has no sentence for it.
  embedding_refused: 422,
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

/** The engine's codes the chat words under another name: a cloud provider may word a refusal of a request
 *  `unsupported_type`, `load_failed` or `invalid_request` too, and a family has one code whoever refuses it. */
const CHAT_CODE: Readonly<Record<string, LocalEngineFailureCode>> = {
  unsupported_type: 'bfi_unsupported_type',
  unsupported_architecture: MODEL_ARCHITECTURE_UNSUPPORTED,
  load_failed: 'bfi_load_failed',
  invalid_request: 'local_request_invalid',
};

/** THE one place an engine's code enters the chat. The message starts with the code the chat words, which is all
 *  a saved transcript row keeps, and keeps the engine's own words after it. */
export function bfiError(e: unknown): unknown {
  if (e instanceof PageEngineError) return e;
  const message = errorMessage(e);
  if (/^invalid_request:\s*prompt_refused:/.test(message)) {
    return new PageEngineError(400, 'prompt_refused', message);
  }
  const code = bfiErrorCode(e);
  const worded = code && Object.hasOwn(CHAT_CODE, code) ? CHAT_CODE[code] : undefined;
  if (worded) return new PageEngineError(BFI_STATUS[code!] ?? 503, worded, `${worded}: ${message}`);
  return code && BFI_STATUS[code] ? new PageEngineError(BFI_STATUS[code], code, message) : e;
}

/** The refusal of a model this device cannot hold. When it needed a GPU that went away, the code
 *  is `gpu_lost` and the message says why the GPU is gone; a family the engine cannot load keeps its
 *  own code (the chat's banner localizes both). `refusal` is what this device said when it refused this
 *  model a turn ago: the message repeats it, so the banner words this turn as it worded that one. Any other
 *  reason is worded by its name in the message; `webgpu_unavailable` is `no_gpu` there, because the chat
 *  reads the other as a GPU that stopped. */
export const unfitError = (reason: string, lostGpu?: string, refusal?: string): PageEngineError => {
  if (lostGpu !== undefined) return new PageEngineError(503, 'gpu_lost', `gpu_lost: ${lostGpu}`);
  if (reason === MODEL_ARCHITECTURE_UNSUPPORTED) return new PageEngineError(503, reason, reason);
  return new PageEngineError(503, MODEL_UNFIT, refusal ?? (reason === 'webgpu_unavailable' ? 'no_gpu' : reason));
};

/** The refusal a trap ends a turn with — its message carries the code the chat's error
 *  banner localizes (`chatErrorAction`). */
export const crashError = (e: unknown): PageEngineError =>
  new PageEngineError(503, 'bfi_engine_crashed', `bfi_engine_crashed: ${errorMessage(e)}`);
