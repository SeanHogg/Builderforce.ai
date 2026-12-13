/**
 * What a bare continuation ("implement", "go", "do it") REFERS to — the person's own
 * earlier request, not whatever else is lying around (chat #177161: "implement" after a
 * review/plan became a run that "finished" two unrelated uncommitted files).
 *
 * PURE — no I/O. One helper for every surface that reads a run's request (the Brain run
 * preamble, the VSIX host's context pack and repo resolution).
 */

import { classifyRequest, isAffirmationText, isContinuationText } from './classifyRequest.js';
import { leftNothingOutstanding, promisesUnfinishedWork } from './requestIntent.js';

/** Longest the earlier ask is carried; a pasted transcript is not the request. */
const MAX_PRIOR_CHARS = 2000;

export interface ContinuationAnchor {
  /** The latest turn was a bare continuation AND a real earlier ask exists. */
  anchored: boolean;
  /** The text to read the run's request from: the anchored request, or `latest` unchanged. */
  request: string;
  /** The earlier ask the continuation points at (clamped); set only when anchored. */
  prior?: string;
}

/**
 * Resolve `latest` against the person's earlier asks (`priorPersonAsks`, OLDEST first,
 * excluding `latest` itself). A chain of continuations ("go" then "implement") anchors
 * to the most recent earlier ask that is itself non-empty and NOT a continuation.
 */
export function anchorContinuation(latest: string, priorPersonAsks: readonly string[]): ContinuationAnchor {
  if (!isContinuationText(latest)) return { anchored: false, request: latest };
  for (let i = priorPersonAsks.length - 1; i >= 0; i--) {
    const ask = (priorPersonAsks[i] ?? '').trim();
    if (!ask || isContinuationText(ask)) continue;
    const prior = ask.length > MAX_PRIOR_CHARS ? `${ask.slice(0, MAX_PRIOR_CHARS)}…` : ask;
    return {
      anchored: true,
      prior,
      request: `${prior}\n\n(The person then said: "${latest.trim()}" — carry the request above out.)`,
    };
  }
  return { anchored: false, request: latest };
}

/** What kind of continuation the latest turn is, once the context has been read. */
export type ContinuationKind = 'imperative' | 'affirmation' | 'none';

export interface ContinuationResolution extends ContinuationAnchor {
  kind: ContinuationKind;
  /** The earlier ask the turn is anchored to; set only when `anchored`. */
  anchor?: string;
}

export interface ContinuationInput {
  /** The person's latest turn. */
  latest: string;
  /** The person's earlier asks, OLDEST first, excluding `latest`. */
  priorAsks: readonly string[];
  /** The previous assistant reply, when the surface has one. */
  previousAssistantText?: string | null;
}

/**
 * THE one continuation decision — every surface (the Brain run preamble, the VSIX context pack and
 * repo resolution) calls this, so they cannot disagree about which turns are re-targeted.
 *
 *  - An IMPERATIVE go-ahead ("implement", "build it", "go ahead", "do it", "start") anchors
 *    whenever a real earlier ask exists.
 *  - A plain AFFIRMATION ("yes", "sure", "approved") answers whatever the assistant last offered —
 *    it anchors only when that reply promised or offered unfinished work AND the earlier ask is
 *    itself a change. "Want me to show the summary?" → "yes" must not re-target the run.
 */
export function resolveContinuation(input: ContinuationInput): ContinuationResolution {
  const { latest, priorAsks, previousAssistantText } = input;
  const none: ContinuationResolution = { kind: 'none', anchored: false, request: latest };
  if (!isContinuationText(latest)) return none;
  const affirmation = isAffirmationText(latest);
  if (affirmation && !promisesUnfinishedWork(previousAssistantText)) return none;
  const kind: ContinuationKind = affirmation ? 'affirmation' : 'imperative';
  const found = anchorContinuation(latest, priorAsks);
  if (!found.anchored || !found.prior) {
    // An imperative with no earlier ask to point at rides on the reply above it: a reply that reported its work DONE (nothing outstanding) makes it a NEW request. A plan that merely promises nothing still reads as the go-ahead to it.
    if (!affirmation && leftNothingOutstanding(previousAssistantText)) return none;
    return { ...none, kind };
  }
  if (affirmation && classifyRequest(found.prior).intent !== 'change') return { ...none, kind };
  return { ...found, kind, anchor: found.prior };
}
