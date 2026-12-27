/**
 * What the person's request MEANS for this run, read once in the preamble: their own
 * words, the directives those words imply, and the goal a hand-off states to coders.
 *
 *   - A bare "Fix" / "do it" / "go ahead" has no subject of its own — it points at the
 *     proposal in the previous assistant turn. Read as a fresh, contextless request it is
 *     genuinely ambiguous, and the model then does the reasonable-looking thing: it asks
 *     what to fix, while the answer sits one message above it. Resolved HERE rather than
 *     left to the model to notice, because the connection is structural and cheap to
 *     verify — a contentless directive landing directly on a turn that promised
 *     unfinished work — and a model that misreads it burns a whole turn asking.
 *   - A change request carries the chat's earlier change asks, so a follow-up never drops
 *     the work it follows (`chatAsks.ts`).
 *
 * The caller places the directives (per-turn block or system prompt); this decides them.
 */

import { classifyRequest, continuationDirective, promisesUnfinishedWork, requestContextAt, resolveContinuation, type RequestContext } from '@builderforce/agent-stall';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import type { RunCell } from './runCell';
import { nowIso, pushTrace } from './runCells';
import { lastAssistantText, latestUserText } from './convoText';
import { chatAsksDirective, chatGoalText, personAsksOf } from './chatAsks';
import { isChangeRequest } from './changeRequest';

export interface RequestReading {
  /**
   * The person's OWN request for this run, captured once. Every later read of the
   * transcript would find the loop's own recovery nudge instead — and the handoff gate in
   * the final-answer hook asks "did the USER ask for a change?", a question a nudge
   * cannot answer.
   */
  userRequest: string;
  /** What the reply above the request says of it (`requestContextAt`) - the one fact every run-side classifier of the request reads. */
  requestContext: RequestContext;
  /** Directives the request implies, in order — none for most requests. */
  directives: string[];
  /** The goal a hand-off states to coders who see none of this chat. */
  goal: string;
}

/** What the reply above the LATEST user turn says of it (`requestContextAt`): the ONE read of the request's context every run-side classifier shares. */
export function latestRequestContext(convo: ChatCompletionMessage[]): RequestContext {
  return requestContextAt(convo, convo.map((m) => m.role).lastIndexOf('user'));
}

/** Capture the user's turn before the loop appends any directives or recovery messages. */
export function captureRequest(convo: ChatCompletionMessage[]) {
  const userRequest = latestUserText(convo);
  const requestContext = latestRequestContext(convo);
  return { userRequest, requestContext, classification: classifyRequest(userRequest, requestContext) };
}

export function readRequest(c: RunCell, convo: ChatCompletionMessage[], mode: string | undefined, captured = captureRequest(convo)): RequestReading {
  const { userRequest, requestContext, classification } = captured;
  const directives: string[] = [];
  const previousAssistantText = lastAssistantText(convo);
  // ONE decision shared with the VSIX context pack (`resolveContinuation`): an imperative
  // go-ahead ("implement") resolves against ANY earlier ask (chat #177161); a bare
  // affirmation ("yes") only when the previous reply promised unfinished work.
  const anchored = resolveContinuation({ latest: userRequest, priorAsks: personAsksOf(convo), previousAssistantText });
  if (anchored.kind !== 'none' && previousAssistantText) {
    directives.push(continuationDirective());
    if (anchored.anchored && anchored.prior) {
      directives.push(
        `THE REQUEST THIS CONTINUES (the person's own words, earlier in this chat): ${anchored.prior}. `
        + 'Carry it out now — it, not any uncommitted file in the working tree, is the task.',
      );
    }
    pushTrace(c, {
      ts: nowIso(),
      category: 'message',
      label: 'turn.continuation_resolved',
      // Say what actually happened: an affirmation only resolves against a reply that promised work; an
      // imperative go-ahead resolves against an earlier ask even when the previous reply promised nothing.
      result: promisesUnfinishedWork(previousAssistantText)
        ? "The user's bare directive was resolved against the previous turn's unfinished proposal, so the run carries that proposal out instead of asking what to fix."
        : "The user's bare go-ahead was resolved against their earlier request (the previous reply promised no unfinished work), so the run carries that request out instead of asking what to do.",
      ...(anchored.anchored && anchored.prior ? { args: { anchoredTo: anchored.prior.slice(0, 200) } } : {}),
    });
  }
  const changeRequest = isChangeRequest(mode, classification);
  const asks = changeRequest ? chatAsksDirective(convo) : null;
  if (asks) directives.push(asks);
  const goal = anchored.anchored ? anchored.request : changeRequest ? chatGoalText(convo) : userRequest;
  return { userRequest, requestContext, directives, goal };
}
