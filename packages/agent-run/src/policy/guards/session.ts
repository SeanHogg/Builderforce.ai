/**
 * policy/guards/session — the per-run guards session map and the RunState binding: which
 * {@link RunGuards} a `PolicyContext` names, and the ports a hook call runs with.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { classifyRequest, hasExplicitQuestionIntent } from "@builderforce/agent-stall";
import type { RunState } from "../../contract.js";
import type { PolicyContext } from "../hooks.js";
import { guardLeversOf, type GuardPorts } from "./ports.js";
import { RunGuards } from "./runGuards.js";

/** Per-run guard sessions, keyed by the run the `PolicyContext` names. */
export const sessions = new WeakMap<object, RunGuards>();

export function sessionOf(ctx: PolicyContext, ports: GuardPorts): RunGuards {
  let s = sessions.get(ctx.state);
  if (!s) {
    const question = !ctx.state.specValidation && hasExplicitQuestionIntent(classifyRequest(ctx.task.request ?? ctx.task.prompt));
    s = new RunGuards(guardLeversOf(ctx.policy.levers), ctx.state.guards, ports, question);
    sessions.set(ctx.state, s);
    ctx.state.guards = s.snapshot();
  }
  return s;
}

/**
 * Drop the run's live guards session at a tick boundary. Everything it must keep is already in `state.guards` (every hook writes
 * its snapshot back), and the session's memory-only fields are not in the checkpoint: the next tick rebuilds the session from the
 * state exactly as a durable resume does.
 */
export function forgetGuardsSession(state: object): void {
  sessions.delete(state);
}

/**
 * The ports a hook call runs with: the surface's own, with the run's STATE bound in. The model get/set default to
 * `ctx.state.model` (so a surface never needs a live-state side channel) and `features` is handed the state; a model default
 * is bound only when a tier ladder is, because a cascade with no ladder has nothing to move along.
 */
export function portsOf(ctx: PolicyContext, ports: GuardPorts): GuardPorts {
  const state = ctx.state;
  const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
  return {
    ...ports,
    ...(!ports.model && ladder ? { model: { get: () => state.model, set: (next: RunState["model"]) => { state.model = next; } } } : {}),
    ...(ports.features ? { features: (step: number) => ports.features!(step, state) } : {}),
  };
}
