/**
 * The failures of an engine on this device that the chat puts into words: the codes, the sentence each one
 * is told with, and the one reading that finds a code in an error. Re-exported by `chatError.ts`, whose
 * `chatErrorAction` turns one into the `local_engine_failed` verdict.
 */
import type { LocalModelRow } from '@seanhogg/builderforce-local-inference/model-store';

/** Why a model does not run on this device, and the label field (`LocalModelLabels` in brain-ui) that says so. A
 *  registry, so a new fit code is one entry here: the model list's rows and the chat's failures both read it. */
export const LOCAL_UNSUPPORTED_LABEL = {
  webgpu_unavailable: 'localReasonWebgpu',
  gpu_refused: 'localReasonGpuRefused',
  shader_f16_unavailable: 'localReasonF16',
  buffer_too_small: 'localReasonBuffer',
  vram_too_small: 'localReasonVram',
  memory_insufficient: 'localReasonMemory',
  engine_unavailable: 'localReasonEngine',
  architecture_unsupported: 'localReasonArchitecture',
} as const satisfies Record<NonNullable<LocalModelRow['reason']>, `localReason${string}`>;

/** A label field of the model list that says why a model does not run here. */
export type LocalReasonField = (typeof LOCAL_UNSUPPORTED_LABEL)[keyof typeof LOCAL_UNSUPPORTED_LABEL];

/** The refusal of a model this device cannot hold: its message names the reason, which is what the chat words. */
export const MODEL_UNFIT = 'model_unfit';

/**
 * Each code, and the label field (`ChatErrorBannerLabels` in brain-ui) whose sentence says it. THE one table: the
 * banner, the transcript row and the editor's native chat all read it, so a code listed here is never shown raw.
 */
export const LOCAL_ENGINE_FAILURE_LABEL = {
  /** A fit's refusal, and a family no local engine loads (the API's 422 and the editor's refusal carry that code too). */
  ...LOCAL_UNSUPPORTED_LABEL,
  /** A wasm trap: the engine restarts on the next send. */
  bfi_engine_crashed: 'engineCrashed',
  /** The engine serving the model went away or went silent mid-answer. */
  page_engine_detached: 'engineDetached',
  /** The turn whose own GPU went away or never opened: sent again, it runs without that GPU or says `gpu_lost`. */
  webgpu_unavailable: 'engineDetached',
  /** The circuit breaker refusing a model that trapped twice within ten minutes on this device. */
  model_keeps_crashing: 'modelKeepsCrashing',
  /** A model that needs the GPU, after the GPU went away. */
  gpu_lost: 'gpuLost',
  /** A model that needs a GPU, on a device that has none or does not give it. */
  no_gpu: LOCAL_UNSUPPORTED_LABEL.webgpu_unavailable,
  gpu_unavailable: LOCAL_UNSUPPORTED_LABEL.webgpu_unavailable,
  /** A model file with a weight type no backend here runs. */
  bfi_unsupported_type: 'modelFormatUnsupported',
  /** The GPU had no memory for the model just now: other programs may be holding it. */
  gpu_out_of_memory: 'gpuMemoryShort',
  /** The model needs a larger buffer than the GPU gives: that does not pass. */
  gpu_buffer_limit: LOCAL_UNSUPPORTED_LABEL.buffer_too_small,
  /** The weights and the working memory are over what a model without a GPU gets here. */
  cpu_memory_exceeded: LOCAL_UNSUPPORTED_LABEL.memory_insufficient,
  /** The conversation is longer than the model reads, after the run already packed it for that window. */
  context_exceeded: 'conversationTooLong',
  /** The model's file did not load: damaged, cut short, or not one the engine reads. */
  bfi_load_failed: 'modelLoadFailed',
  /** A fine-tuned adapter the engine or the store refused: its config, its base's family, or the merge. */
  adapter_refused: 'modelLoadFailed',
  adapter_config_invalid: 'modelLoadFailed',
  adapter_architecture_mismatch: 'modelLoadFailed',
  /** The model's own chat template refuses the conversation. */
  prompt_refused: 'promptRefused',
  /** The engine does not take this request, or a message in it (an image, a tool's answer). */
  local_request_invalid: 'promptRefused',
  no_messages: 'promptRefused',
  last_message_not_user: 'promptRefused',
  non_text_content_unsupported: 'promptRefused',
  tool_messages_unsupported: 'promptRefused',
  /** The model is not one this device's engine knows (any more). */
  local_model_not_found: 'engineFailed',
  /** Everything else, a later engine's new code included: the general sentence, with the engine's words kept in the message. */
  bfi_unavailable: 'engineFailed',
  bfi_engine_unavailable: 'engineFailed',
  bfi_engine_failed: 'engineFailed',
  webllm_unavailable: 'engineFailed',
  webllm_engine_unavailable: 'engineFailed',
  webllm_engine_failed: 'engineFailed',
  webllm_cache_unreadable: 'engineFailed',
  browser_unavailable: 'engineFailed',
  browser_engine_unavailable: 'engineFailed',
  browser_engine_failed: 'engineFailed',
  [MODEL_UNFIT]: 'engineFailed',
} as const;

export type LocalEngineFailureCode = keyof typeof LOCAL_ENGINE_FAILURE_LABEL;

export const LOCAL_ENGINE_FAILURE_CODES = Object.keys(LOCAL_ENGINE_FAILURE_LABEL) as readonly LocalEngineFailureCode[];

/** A bare `webgpu_unavailable` is a fit's reason (this device has no GPU), not an engine that stopped: only `<code>: <detail>`
 *  is. `model_unfit` is left out: it is only the wrapper of the reason that follows it. */
const LOCAL_ENGINE_CODE_RE = new RegExp(
  `\\b(${LOCAL_ENGINE_FAILURE_CODES.filter((code) => code !== MODEL_UNFIT).join('|').replace('webgpu_unavailable', '$&(?=:)')})\\b`,
);
const MODEL_UNFIT_RE = new RegExp(`\\b${MODEL_UNFIT}\\b`);

/** The page-engine failure `code` names, or the one a message carries as a word. */
export function localEngineCode(code: string | undefined, message: string): LocalEngineFailureCode | undefined {
  if (code && code !== MODEL_UNFIT && Object.hasOwn(LOCAL_ENGINE_FAILURE_LABEL, code)) return code as LocalEngineFailureCode;
  const named = LOCAL_ENGINE_CODE_RE.exec(message)?.[1] as LocalEngineFailureCode | undefined;
  return named ?? (code === MODEL_UNFIT || MODEL_UNFIT_RE.test(message) ? MODEL_UNFIT : undefined);
}

/** The fields a failure's sentence is read from. */
export type LocalEngineFailureField = (typeof LOCAL_ENGINE_FAILURE_LABEL)[LocalEngineFailureCode] | 'modelCannotRunHere';

/** The longest a template's own reason is quoted. */
const TEMPLATE_REASON_CHARS = 200;

/** Why the model's chat template refused the conversation, in its own words (`prompt_refused: <reason>`): one line, short,
 *  and without the marks a host that renders Markdown would read, because the words come from the model's file. */
function templateReason(message: string): string {
  const said = (/.*\bprompt_refused:([^\r\n]*)/.exec(message)?.[1] ?? '').replace(/[[\]<>`]/g, '').trim();
  return said.length > TEMPLATE_REASON_CHARS ? `${said.slice(0, TEMPLATE_REASON_CHARS)}…` : said;
}

/**
 * The sentence for `code`, in the host's words. The model list's reasons say only what is missing, which is all its rows
 * have room for: `modelCannotRunHere` (with a literal `{reason}`) adds what to do next. `message` is the failure's own
 * text: a template's reason is quoted from it after the sentence.
 */
export function localEngineFailureText(
  code: LocalEngineFailureCode,
  say: (field: LocalEngineFailureField) => string | undefined,
  message = '',
): string | undefined {
  const field = LOCAL_ENGINE_FAILURE_LABEL[code];
  const text = say(field);
  if (!text) return text;
  if (field === 'promptRefused') {
    const reason = templateReason(message);
    return reason ? `${text} (${reason})` : text;
  }
  if (!field.startsWith('localReason')) return text;
  return say('modelCannotRunHere')?.replace('{reason}', () => text) ?? text;
}
