/**
 * turnTail - what the last request's volatile tail cost, so a model hand-off can charge it.
 *
 * The tail (the context pack, the memory brief and the surface's own sections, `withVolatileTail`) rides LAST on every request and
 * is never part of the transcript, so the compaction policy does not see it. The kernel measures it as it builds a request and the
 * hand-off reads the figure when the serving model changes: the next request carries a tail about as large as the last one did.
 * The figure is kept in `RunState.tailTokens`, so a run resumed from its JSON checkpoint charges the same tail the live run does.
 */

import { defaultEstimateTokens, isVolatileTail, messageTokens } from "./policy/compaction/pack.js";
import type { RunMessage } from "./contract.js";
import type { RenderedTail } from "./turnContext.js";

/** Record the volatile tail of a request just built (none ⇒ 0), and hand the request back. */
export function measureTurnTail(state: { tailTokens?: number }, request: RunMessage[]): RunMessage[] {
  const last = request.at(-1);
  recordTurnTail(state, last !== undefined && isVolatileTail(last) ? messageTokens(last, defaultEstimateTokens) : 0);
  return request;
}

/** Record the tail the turn already rendered and measured (`prepareTurn`), and hand its rows back: the same figure, never re-estimated. */
export function preparedTail(state: { tailTokens?: number }, rendered: RenderedTail): readonly RunMessage[] {
  recordTurnTail(state, rendered.rowTokens);
  return rendered.rows;
}

function recordTurnTail(state: { tailTokens?: number }, tokens: number): void {
  if (tokens > 0) state.tailTokens = tokens;
  else delete state.tailTokens;
}

/** The tokens the volatile tail of the run's latest request cost (0 before the first request). */
export function turnTailTokens(state: { tailTokens?: number }): number {
  return state.tailTokens ?? 0;
}
