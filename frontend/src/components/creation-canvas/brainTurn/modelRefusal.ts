/**
 * A canvas turn refused because NO MODEL could take it — nothing on this device (Local
 * only, or no cloud route), Specific model with nothing picked, a picked model that can
 * only chat (it cannot use the board's tools), or an on-device engine that failed. Each verdict has a remedy the person can act on (Switch to Hybrid,
 * Download a local model, Pick a model), so it is NOT written into the transcript as a
 * plain system line the person can only read: it is held as the board's live refusal and
 * rendered by THE web banner (`BrainErrorBanner` → the shared `ChatErrorBanner`) beside
 * the conversation, with the request kept so "Switch to Hybrid" re-sends it.
 */
import { chatErrorAction, type ChatErrorAction } from '@seanhogg/builderforce-brain-embedded';

export interface CanvasModelRefusal {
  /** The request the verdict refused — what "Switch to Hybrid" sends again. */
  request: string;
  /** The sentence the turn failed with, in the person's language. */
  message: string;
  /** The verdict the banner reads its remedies from. */
  action: ChatErrorAction;
}

// `adapter_base_missing` / `model_not_downloaded`: the banner's "Download {model}" fetches the named ref.
// `failover_off` / `model_unresponsive` (PRD 51 D3): the picked model failed and nothing else may answer; the banner's remedy opens the failover control / model menu.
const MODEL_VERDICTS: ReadonlySet<ChatErrorAction['kind']> = new Set(['no_local_model', 'no_specific_model', 'model_lacks_tools', 'local_engine_failed', 'failover_off', 'model_unresponsive', 'adapter_base_missing', 'model_not_downloaded']);

/** The verdict when `error` is a no-model refusal with a remedy, else null. */
export function modelRefusalAction(error: unknown): ChatErrorAction | null {
  // A run that failed before its settle left its verdict on the run cell; the sequencer carries it on the error (`creationCanvasAi.ts`).
  const action = chatErrorAction(error) ?? (error as { errorAction?: ChatErrorAction | null } | null)?.errorAction ?? null;
  return action && MODEL_VERDICTS.has(action.kind) ? action : null;
}
