/**
 * regression: the D1 cascade's steer is shown on ONE turn and cleared at that turn's end, whether the run continues inline
 * (one live state, one guards session) or resumes from its JSON checkpoint. On a resumed tick whose forced turn is a retry
 * (`state.retryForced`: the kernel skips `forcedTurn`), the brief (`guardsTurnNote`) is read before any guard hook built the
 * run's session; what it showed must reach that session, or the steer is shown again on the next turn.
 */
import { describe, expect, it } from "vitest";
import type { TierLadder } from "@builderforce/run-policy";
import { createGuardsHook, type PolicyContext, type RunState } from "../../src/index.js";
import { guardsTurnNote } from "../../src/policy/guards/index.js";
import { policyCtx } from "../support/policyContext.js";

const LADDER: TierLadder = { candidates: ["weak-model", "strong-model"], rankOf: (model) => (model === "strong-model" ? 2 : 1) };
const LEVERS = ["d1_verifier_cascade", "a3_progress_detector"] as const;

/** Tick 1: a soft weak-first seed, then a blocked finish attempt escalates and leaves a cascade steer for the next turn. */
async function firstTick() {
  const hook = createGuardsHook({ cascade: { ladder: LADDER } });
  const ctx = policyCtx({ policy: { levers: [...LEVERS] } });
  const seeded = await hook.seed!(ctx);
  if (seeded) ctx.state.model = seeded;
  await hook.finish!(ctx, { block: "The change has no test.", reason: "no_test" });
  await hook.endTurn!(ctx, "Tried to finish.");
  return { hook, ctx };
}

/** The next two turns of a tick, as the kernel orders them; `retried` reuses the saved forced turn, so `forcedTurn` is skipped. */
async function twoTurns(hook: ReturnType<typeof createGuardsHook>, ctx: PolicyContext, retried: boolean) {
  const notes: string[] = [];
  for (let turn = 0; turn < 2; turn += 1) {
    if (!retried || turn > 0) await hook.forcedTurn!(ctx, { select: async () => [], cache: {} as never });
    notes.push(guardsTurnNote(ctx));
    await hook.endTurn!(ctx, `Turn ${turn}.`);
  }
  return { notes, guards: JSON.parse(JSON.stringify(ctx.state.guards)) as RunState["guards"] };
}

describe("regression: the cascade steer is shown once, inline and after a JSON resume", () => {
  for (const retried of [false, true]) {
    it(`inline and JSON-resumed runs show and clear the steer identically (${retried ? "retryForced: forced turn reused" : "forced turn asked"})`, async () => {
      const inline = await firstTick();
      const checkpoint = JSON.parse(JSON.stringify(inline.ctx.state)) as RunState;
      const steer = checkpoint.guards.cascade?.steer;
      expect(steer).toBeTruthy();
      expect(checkpoint.guards.cascade?.steerShown).toBeUndefined();

      const live = await twoTurns(inline.hook, inline.ctx, retried);
      // A fresh state object: no guards session exists for it, as on a durable host's next tick.
      const resumedCtx: PolicyContext = { ...inline.ctx, state: { ...checkpoint, retryForced: { selected: [] } } };
      const resumed = await twoTurns(inline.hook, resumedCtx, retried);

      expect(live.notes[0]).toContain(steer!);
      expect(live.notes[1] ?? "").not.toContain(steer!);
      expect(resumed.notes).toEqual(live.notes);
      expect(resumed.guards).toEqual(live.guards);
      expect(resumed.guards.cascade?.steer).toBeUndefined();
    });
  }
});
