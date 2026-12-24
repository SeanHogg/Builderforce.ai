/**
 * regression: a tick that ends mid-turn after a FAILING edit (it pauses or parks before the turn's `endTurn`) checkpoints the
 * D7 post-edit check, so the JSON resume folds that failure into the D1 `code_edit` verdict at the turn's end exactly as the
 * in-process continuation does: the same failed verdict recorded, the same escalation, the same guards state after.
 */
import { describe, expect, it } from "vitest";
import type { TierLadder } from "@builderforce/run-policy";
import { createGuardsHook, type PolicyContext, type RunState } from "../../src/index.js";
import { policyCtx } from "../support/policyContext.js";

const LADDER: TierLadder = { candidates: ["weak-model", "strong-model"], rankOf: (model) => (model === "strong-model" ? 2 : 1) };
const LEVERS = ["d1_verifier_cascade", "d7_deterministic_handlers"] as const;

describe("regression: a failing edit's verdict crosses a tick boundary", () => {
  it("the JSON resume folds the failure into the code_edit verdict at endTurn, as the in-process continuation does", async () => {
    const outcomes: { passed: boolean; verifier: string; weakModel?: string }[] = [];
    const hook = createGuardsHook({ cascade: { ladder: LADDER, recordOutcome: async (row) => { outcomes.push({ passed: row.passed, verifier: row.verifier, weakModel: row.weakModel }); } } });
    const ctx = policyCtx({ policy: { levers: [...LEVERS] } });
    const seeded = await hook.seed!(ctx);
    if (seeded) ctx.state.model = seeded;
    const weak = ctx.state.model.model;
    expect(weak).toBe("weak-model");

    // The turn's edit lands broken; the tick then pauses (or parks) before the turn ends.
    const noted = await hook.observe!(ctx, { id: "w1", name: "write_file", args: { path: "cfg.json", content: '{ "a": ' } }, { ok: true });
    expect(JSON.stringify(noted)).toMatch(/Post-edit check FAILED/);
    const checkpoint = JSON.parse(JSON.stringify(ctx.state)) as RunState;
    expect(checkpoint.guards.turnEdits?.count).toBe(1);
    expect(checkpoint.guards.turnEdits?.errors.length).toBeGreaterThan(0);

    // In-process: the live state's turn ends.
    await hook.endTurn!(ctx, "Wrote cfg.json.");
    const live = { model: ctx.state.model.model, guards: JSON.parse(JSON.stringify(ctx.state.guards)) as RunState["guards"], outcomes: [...outcomes] };

    // Durable: a fresh state from the checkpoint (no guards session for it yet) ends the same turn.
    outcomes.length = 0;
    const resumedCtx: PolicyContext = { ...ctx, state: checkpoint };
    await hook.endTurn!(resumedCtx, "Wrote cfg.json.");

    expect(live.outcomes).toEqual([expect.objectContaining({ passed: false, verifier: "changed_files", weakModel: weak })]);
    expect(outcomes).toEqual(live.outcomes);
    expect(live.model).not.toBe(weak);
    expect(resumedCtx.state.model.model).toBe(live.model);
    expect(resumedCtx.state.guards).toEqual(live.guards);
    // Folded once: the turn's checks are spent on both hosts.
    expect(live.guards.turnEdits).toBeUndefined();
  });
});
