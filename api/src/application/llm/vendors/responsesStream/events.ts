/**
 * The Responses-stream event shape and the small pure helpers every part of the
 * Responses → chat-SSE transform shares. No state lives here.
 */

/** The Responses stream events this transform reads. Anything else is ignored. */
export interface ResponsesStreamEvent {
  type?: string;
  delta?: unknown;
  output_index?: number;
  /** `response.function_call_arguments.done` carries the call's COMPLETE arguments. */
  arguments?: unknown;
  item?: { type?: string; call_id?: string; id?: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } };
  /** `function_call_arguments.*` frames identify the call by item id when `output_index` is absent. */
  item_id?: string;
  /** `output` rides the terminal frame: the turn's complete item list, authoritative for order. */
  response?: { id?: string; usage?: unknown; error?: { message?: string } | string; output?: unknown };
  /** OpenAI chat-completions chunks mixed onto a Responses stream (observed on SuperGrok). */
  choices?: Array<{ delta?: Record<string, unknown>; finish_reason?: string | null }>;
  error?: { message?: string } | string;
  /** xAI's `response.doom_loop_check` payload: the CUMULATIVE set of loop triggers so far. */
  doom_loop_check?: { triggers?: unknown };
}

/**
 * Loosest tail-repetition threshold still treated as a real loop — grok-build's default
 * recovery policy (`DoomLoopRecoveryPolicy::DEFAULT_MAX_THRESHOLD`). Lower is tighter.
 */
const DOOM_LOOP_MAX_THRESHOLD = 64;
/** `tail_repetition:{threshold}@{channel}`, in the reasoning or the visible reply. */
const TAIL_REPETITION = /^tail_repetition:(\d+)@(?:thinking|response)$/;

/**
 * The trigger that makes this check a real loop, or null. A tail repetition counts in
 * EITHER channel. grok-build acts only on `@thinking` and leaves a visible loop to its
 * user, but here a visible loop is a failed turn too: chat #105's Grok wrote an
 * ever-growing tool name (`…_reset_all_reset_all_reset_all`) line after line, where no
 * line repeats verbatim and each repeated unit is too short for the client's own guard.
 * `low_logprob` and unknown kinds stay warn-only.
 */
export function confidentDoomLoopTrigger(event: ResponsesStreamEvent): string | null {
  const triggers = event.doom_loop_check?.triggers;
  if (!Array.isArray(triggers)) return null;
  for (const trigger of triggers) {
    const match = typeof trigger === 'string' ? TAIL_REPETITION.exec(trigger) : null;
    if (match && Number(match[1]) <= DOOM_LOOP_MAX_THRESHOLD) return trigger as string;
  }
  return null;
}

/**
 * Slot key for a call first seen in the terminal output list. Past any streamed
 * `output_index`, so a rebuilt call can never land on a slot a streamed one holds.
 */
export const TERMINAL_INDEX_BASE = 1_000_000;

/** The visible text of a terminal `message` item: its `output_text` parts, joined. */
export function messageText(item: Record<string, unknown>): string {
  const content = item['content'];
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => part as { type?: unknown; text?: unknown } | null)
    .filter((part) => part?.type === 'output_text' && typeof part.text === 'string')
    .map((part) => part!.text as string)
    .join('');
}

/** The chunk envelope every emitted frame shares. */
export function chunk(id: string, model: string, body: Record<string, unknown>): string {
  return `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, ...body })}\n\n`;
}

/** An OpenAI-shaped upstream-error frame followed by `[DONE]`. */
export function upstreamErrorFrames(message: string): string[] {
  return [
    `data: ${JSON.stringify({ error: { message, type: 'upstream_error' } })}\n\n`,
    'data: [DONE]\n\n',
  ];
}

/** Read the human-readable message out of a `response.failed` / `error` frame. */
export function errorMessage(event: ResponsesStreamEvent): string {
  const err = event.response?.error ?? event.error;
  if (typeof err === 'string') return err;
  return err?.message ?? 'Responses stream failed';
}
