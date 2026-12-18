/**
 * THE role rule for tool-less turns (pipeline-bench D4), as every surface asks it: an ordinary tool-less turn is conversation
 * (`chat`); a FINAL turn — A3's, the forced ladder's, a surface's own final menu, or the closing synthesis of a run that had
 * tools — is the run's report and keeps the run's role. Every decision carries the role table's sampling.
 */

import { describe, expect, it } from "vitest";
import { initialRunPolicy } from "@builderforce/run-policy";
import type { ToolSchema } from "@builderforce/agent-tools";
import { closingModelContext, modelContext } from "../../src/turnModel.js";
import { modelHook, turnDecision } from "../../src/policy/model/index.js";
import type { ModelDecision, PolicyContext } from "../../src/policy/hooks.js";
import type { RunPolicy } from "../../src/contract.js";

const TOOL: ToolSchema = { type: "function", function: { name: "read_file", description: "read", parameters: { type: "object", properties: {} } } } as ToolSchema;

const POLICY = { entryPoint: "test", toolScope: "ticket", role: "code", levers: [], budgets: {} } as unknown as RunPolicy;

/** The model hook's decision for a context (it always decides: the policy hook never declines). */
const resolve = async (ctx: PolicyContext): Promise<ModelDecision> => (await modelHook.resolve(ctx)) as ModelDecision;

function ctxOf(tools: readonly ToolSchema[], policy: RunPolicy = POLICY, phase: "plan" | "code" = "plan"): PolicyContext {
  return { policy, state: { model: initialRunPolicy({ startPhase: phase }) }, tools: [...tools], messages: [], step: 1, turn: 1 } as unknown as PolicyContext;
}

describe("modelContext", () => {
  it("marks a final turn final whoever made it so, and leaves an ordinary turn alone", () => {
    for (const finalBy of ["guards", "forced", "surface"] as const) expect(modelContext(ctxOf([]), [], finalBy).finalTurn).toBe(true);
    expect(modelContext(ctxOf([]), [], undefined).finalTurn).toBeUndefined();
  });

  it("regression: a surface's own final turn keeps the run's role instead of asking chat", async () => {
    const decision = await resolve(modelContext(ctxOf([TOOL]), [], "surface"));
    expect(decision).toMatchObject({ role: "plan", sampling: { temperature: 0 } });
  });
});

describe("closingModelContext", () => {
  it("advertises no tools, and is final only for a run that offered tools", () => {
    const closing = closingModelContext(ctxOf([TOOL]), [TOOL]);
    expect(closing.tools).toEqual([]);
    expect(closing.finalTurn).toBe(true);
    expect(closingModelContext(ctxOf([]), []).finalTurn).toBeUndefined();
  });

  it("regression: canvas plan-only turns all ask the plan role, the closing synthesis included", async () => {
    const working = await resolve(ctxOf([TOOL]));
    const closing = await resolve(closingModelContext(ctxOf([TOOL]), [TOOL]));
    expect(working.role).toBe("plan");
    expect(closing.role).toBe("plan");
    expect(closing.sampling).toEqual({ temperature: 0 });
  });

  it("a conversation (no tools ever offered) still closes in the chat role", async () => {
    expect(await resolve(closingModelContext(ctxOf([]), []))).toMatchObject({ role: "chat", sampling: { temperature: 0.3 } });
  });
});

describe("the model decision's sampling", () => {
  it("regression: every turn decision carries the role table's sampling", () => {
    expect(turnDecision(POLICY, initialRunPolicy({ startPhase: "plan" }), true, () => undefined).sampling).toEqual({ temperature: 0 });
    expect(turnDecision(POLICY, initialRunPolicy({ startPhase: "code" }), true, () => undefined).sampling).toEqual({ temperature: 0.2 });
    expect(turnDecision(POLICY, initialRunPolicy({ startPhase: "code" }), false, () => undefined).sampling).toEqual({ temperature: 0.3 });
  });

  it("regression: an operator's sampling outranks the table on the run's turns", () => {
    const policy = { ...POLICY, sampling: { temperature: 0.9 } } as RunPolicy;
    expect(turnDecision(policy, initialRunPolicy(), true, () => undefined).sampling).toEqual({ temperature: 0.9 });
  });

  it("regression: sampling is decided once per turn, on the decision; the turn fields carry none (N1)", () => {
    expect(modelHook.turnFields?.(ctxOf([TOOL], POLICY, "code"))).toMatchObject({ role: "code" });
    expect(modelHook.turnFields?.(ctxOf([TOOL], POLICY, "code"))).not.toHaveProperty("sampling");
  });
});
