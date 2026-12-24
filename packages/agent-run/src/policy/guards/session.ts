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
    // The verdict is decided once per run and persisted (`state.guards.question`): a resumed run never re-classifies a question.
    const question = ctx.state.guards?.question === true
      || (!ctx.state.specValidation && hasExplicitQuestionIntent(classifyRequest(ctx.task.request ?? ctx.task.prompt)));
    s = new RunGuards(guardLeversOf(ctx.policy.levers), ctx.state.guards, ports, question);
    sessions.set(ctx.state, s);
    ctx.state.guards = s.snapshot();
  }
  return s;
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
