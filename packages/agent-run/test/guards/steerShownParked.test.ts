/**
 * regression: a tick whose brief showed the D1 cascade's steer and then PARKED (its batch asked the person: the checkpoint is
 * saved before the turn's `endTurn`, with no guard hook after the brief) checkpoints that the steer was shown — also while the
 * run's guards session is live (`guardsTurnNote` writes it back for a live session too). The JSON resume answers the parked
 * call, ends that turn, and never shows the steer again on the next turn, exactly as the live continuation does.
 */
import { describe, expect, it } from "vitest";
import type { TierLadder } from "@builderforce/run-policy";
import { createGuardsHook, type PolicyContext, type RunState } from "../../src/index.js";
import { guardsTurnNote } from "../../src/policy/guards/index.js";
import { policyCtx } from "../support/policyContext.js";

const LADDER: TierLadder = { candidates: ["weak-model", "strong-model"], rankOf: (model) => (model === "strong-model" ? 2 : 1) };
const LEVERS = ["d1_verifier_cascade", "a3_progress_detector"] as const;

/** The parked turn ends (its call answered) and the next turn opens: what that next turn's brief says, and the guards after it. */
async function answerThenNextTurn(hook: ReturnType<typeof createGuardsHook>, ctx: PolicyContext) {
  await hook.endTurn!(ctx, "Asked the person.");
  await hook.forcedTurn!(ctx, { select: async () => [], cache: {} as never });
  const note = guardsTurnNote(ctx);
  await hook.endTurn!(ctx, "Carried on.");
  return { note, guards: JSON.parse(JSON.stringify(ctx.state.guards)) as RunState["guards"] };
}

describe("regression: a steer shown on a tick that parks before its turn ends", () => {
  it("is checkpointed as shown by the live session, and the JSON resume never shows it on an extra turn", async () => {
    // Tick 1: a soft weak-first seed, then a refused finish escalates and leaves a cascade steer for the next turn.
    const hook = createGuardsHook({ cascade: { ladder: LADDER } });
    const ctx = policyCtx({ policy: { levers: [...LEVERS] } });
    const seeded = await hook.seed!(ctx);
    if (seeded) ctx.state.model = seeded;
    await hook.finish!(ctx, { block: "The change has no test.", reason: "no_test" });
    await hook.endTurn!(ctx, "Tried to finish.");
    const steer = ctx.state.guards.cascade?.steer;
    expect(steer).toBeTruthy();

    // Tick 2, on the LIVE session: the turn opens, its brief shows the steer, and its batch parks on ask-human.
    await hook.forcedTurn!(ctx, { select: async () => [], cache: {} as never });
    expect(guardsTurnNote(ctx)).toContain(steer!);
    const checkpoint = JSON.parse(JSON.stringify(ctx.state)) as RunState;
    expect(checkpoint.guards.cascade?.steerShown).toBe(true);

    // The live continuation, and the durable host's resume of the checkpoint (a fresh state: no session for it yet).
    const live = await answerThenNextTurn(hook, ctx);
    const resumed = await answerThenNextTurn(hook, { ...ctx, state: checkpoint });

    expect(live.note).not.toContain(steer!);
    expect(resumed.note).not.toContain(steer!);
    expect(resumed.note).toBe(live.note);
    expect(resumed.guards).toEqual(live.guards);
    expect(resumed.guards.cascade?.steer).toBeUndefined();
  });
});
