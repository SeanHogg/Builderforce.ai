/**
 * policy/stall/refusal - a governance gate refused one of this run's calls.
 *
 * The gate's own refusal tells the model to "accomplish the task another way, or finish and explain why it cannot proceed". A run
 * that has been refused and then answers in words has done the second: re-prompting that answer for "narrating" would send the model
 * back at the very calls the gate refused. The gate marks the run here (`noteGateRefusal`), and the stall judgement accepts a reply
 * that says something (`gateRefused`). An empty turn is still a stall.
 *
 * The mark rides `StallState.said` (the run's own list of one-time stall facts), so it survives a stepped run like the rest of the ladder.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import type { PolicyContext } from "../hooks.js";

/** The `StallState.said` marker: a gate refused a call of this run. */
export const GATE_REFUSED_ID = "gate_refused";

/** Remember that a governance gate refused a call of this run. */
export function noteGateRefusal(ctx: PolicyContext): void {
  const said = ctx.state.stall?.said ?? [];
  if (said.includes(GATE_REFUSED_ID)) return;
  ctx.state.stall = { ...(ctx.state.stall ?? { recoveriesUsed: 0 }), said: [...said, GATE_REFUSED_ID] };
}

/** Whether a governance gate refused a call of this run (a block, or an approval that was not granted). */
export function gateRefused(ctx: PolicyContext): boolean {
  return (ctx.state.stall?.said ?? []).includes(GATE_REFUSED_ID) || Object.keys(ctx.state.refusedCalls ?? {}).length > 0;
}
