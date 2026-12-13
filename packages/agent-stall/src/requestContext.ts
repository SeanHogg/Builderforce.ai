/**
 * What the classifier may know about a request, derived from the CONVERSATION - the ONE place that turns "the turns above this message"
 * into a {@link RequestContext}, so the progress panel, the change budget, the outcome grade, the self-review ship gate and the stall gates
 * all read a bare "ok" the same way (`classifyRequest` decides; this only supplies the fact it needs).
 *
 * The fact is whether the previous assistant turn OFFERED or PROMISED work (`promisesUnfinishedWork`, the rule `resolveContinuation`
 * reads). When there is NO previous assistant text (a first message, or the offer was compacted away) the answer is UNKNOWN - the empty
 * context, the classifier's old behaviour - never "no offer".
 */

import type { RequestContext } from './classifyRequest.js';
import { promisesUnfinishedWork } from './requestIntent.js';

/** The conversation shape this reads: a role and (when it is text) a string content. */
export interface ChatTurnLike {
  role: string;
  content?: unknown;
}

const textOf = (turn: ChatTurnLike): string => (typeof turn.content === 'string' ? turn.content : '');

/** The context a message gets from the reply above it: unknown when there is no such reply text. */
export function requestContextAfter(previousAssistantText: string | null | undefined): RequestContext {
  if (!previousAssistantText || !previousAssistantText.trim()) return {};
  return { previousOffersWork: promisesUnfinishedWork(previousAssistantText) };
}

/** The context of `turns[index]`: judged on the nearest assistant turn WITH text above it (a tool-call turn has none). */
export function requestContextAt(turns: readonly ChatTurnLike[], index: number): RequestContext {
  for (let i = Math.min(index, turns.length) - 1; i >= 0; i--) {
    const turn = turns[i]!;
    if (turn.role === 'assistant' && textOf(turn).trim()) return requestContextAfter(textOf(turn));
  }
  return {};
}

/**
 * The context of the user turn that said `ask`: the LATEST user turn with that text (a chat can hold two "ok"s; the run in hand is
 * the later one). Unknown when no user turn carries it.
 */
export function requestContextOfAsk(turns: readonly ChatTurnLike[], ask: string | null | undefined): RequestContext {
  const wanted = (ask ?? '').trim();
  if (!wanted) return {};
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i]!.role === 'user' && textOf(turns[i]!).trim() === wanted) return requestContextAt(turns, i);
  }
  return {};
}
