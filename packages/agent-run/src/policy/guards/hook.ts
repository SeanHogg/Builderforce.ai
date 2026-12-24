/**
 * policy/guards/hook — the composition's guards hook: {@link createGuardsHook} wires one run's
 * {@link RunGuards} session onto the kernel's hooks.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import type { ToolSchema } from "@builderforce/agent-tools";
import type { GuardsHook, PolicyContext, PolicyToolCall } from "../hooks.js";
import type { GuardPorts } from "./ports.js";
import type { CacheServedStreak } from "../tools/cacheServedStreak.js";
import { portsOf, sessionOf } from "./session.js";

/**
 * The guards hook for a surface's engine couplings. It has no `beforeDispatch`: A3 never
 * parks the run on a human question (its last rung is `finish`); `observe` runs the D7 post-edit
 * check on the result and feeds the D1 cascade + A3 progress detector; `endTurn` folds
 * the turn — the turn's text first, so an unkept readiness claim counts (WS8p);
 * `isReadOnly` is D8's port, which the composition hands the kernel.
 *
 * The levers come from `RunPolicy.levers`, never from the entry point. The ports are the
 * surface's: an adapter binds them with `composePolicyHooks({ guards: createGuardsHook(ports) })`.
 * `RunGuards` also exposes `isReadOnly` (the D8 port) for the composition.
 */
export function createGuardsHook(surfacePorts: GuardPorts = {}): GuardsHook {
  return {
    async observe(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError?: boolean) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const noted = await g.checkEdit(call, result, ports);
      g.observe(call, result, isError);
      ctx.state.guards = g.snapshot();
      // D7: a failed post-edit check reaches the model on that call's own result.
      return noted !== result ? { data: noted } : undefined;
    },
    async endTurn(ctx: PolicyContext, content: string) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      // The turn's text as the surface reads it (reasoning included, `DeliveryLedger.judged`), against what its calls did.
      g.noteTurnText(ctx.ports.delivery?.judged?.(content) ?? content);
      await g.endTurn(ctx.step, ports);
      ctx.state.guards = g.snapshot();
    },
    async forcedTurn(ctx: PolicyContext, env: { select(): Promise<readonly ToolSchema[]>; cache: CacheServedStreak }) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const decided = await g.forcedTurn(ctx, env, ports);
      ctx.state.guards = g.snapshot();
      return decided;
    },
    isFinishing(ctx: PolicyContext) {
      return sessionOf(ctx, portsOf(ctx, surfacePorts)).finishing;
    },
    isReadOnly(ctx: PolicyContext, name: string) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).isReadOnly(name);
    },
    finalTurn(ctx: PolicyContext) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).finalTurnDue;
    },
    finalTurnDone(ctx: PolicyContext) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      g.finalTurnDone();
      ctx.state.guards = g.snapshot();
    },
    async seed(ctx: PolicyContext) {
      const ports = portsOf(ctx, surfacePorts);
      const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
      if (!ladder) return undefined;
      const seeded = await sessionOf(ctx, ports).seedModel(ctx.state.model, {
        strict: ctx.policy.modelStart?.strict === true,
        ladder,
        features: ports.features?.(0) ?? { actionType: "other", role: ctx.policy.role, promptTokens: 0, toolCount: ctx.tools.length, turnIndex: 0 },
      });
      ctx.state.guards = sessionOf(ctx, ports).snapshot();
      return seeded;
    },
    reasoning(ctx: PolicyContext) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).reasoning(undefined);
    },
    async finish(ctx: PolicyContext, verdict: { block: string | null; reason?: string }) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const block = await g.finish(verdict, ctx.step, ports);
      ctx.state.guards = g.snapshot();
      return block;
    },
  };
}

/** The guards hook with no engine couplings: A3's steer and its readiness claims still work. */
export const guardsHook: GuardsHook = createGuardsHook();
