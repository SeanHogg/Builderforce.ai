/**
 * What a bare continuation ("implement", "go", "do it") REFERS to — the person's own
 * earlier request, not whatever else is lying around (chat #177161: "implement" after a
 * review/plan became a run that "finished" two unrelated uncommitted files).
 *
 * PURE — no I/O. One helper for every surface that reads a run's request (the Brain run
 * preamble, the VSIX host's context pack and repo resolution).
 */

import { isContinuationText } from './classifyRequest.js';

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
