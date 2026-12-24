/**
 * policy/guards/turnNote — the guards' contribution to the next turn's brief (the volatile tail).
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import type { PolicyContext } from "../hooks.js";
import { guardLeversOf } from "./ports.js";
import { RunGuards } from "./runGuards.js";
import { sessions } from "./session.js";

/**
 * The A3 / D1 / D7 notes the next turn opens with (the volatile tail, never the cached
 * prefix): the progress detector's steer, the cascade's note and the sandbox checks'
 * failures. Empty when the guards have nothing to say. The memory policy composes it
 * into the turn's brief (the volatile tail).
 */
export function guardsTurnNote(ctx: PolicyContext): string {
  // A resumed tick asks for the brief before any guard hook ran on its state (a retried forced turn skips `forcedTurn`):
  // read the notes from the saved `state.guards` (as `sessionOf` rebuilds them), without caching that portless session —
  // the hooks build the run's own, with the surface's ports, which this caller does not hold. What showing the notes
  // changed (the cascade steer is now on this turn's request) is written back to `state.guards`, so the session the hooks
  // build next clears that steer at the turn's end exactly as the live session does.
  const live = sessions.get(ctx.state);
  const s = live ?? new RunGuards(guardLeversOf(ctx.policy.levers), ctx.state.guards);
  const note = s.tailSections().filter((part) => part.trim().length > 0).join("\n\n");
  const cascade = ctx.state.guards.cascade;
  // Written for a live session too: a tick that ends before the turn's next guard hook still checkpoints that the steer was shown.
  if (cascade && !cascade.steerShown && s.cascade.steerOnShow) ctx.state.guards = { ...ctx.state.guards, cascade: { ...cascade, steerShown: true } };
  return note;
}
