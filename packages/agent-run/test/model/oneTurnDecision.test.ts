import { expect, it, vi } from "vitest";
import { initialRunPolicy, nextTurn } from "@builderforce/run-policy";
import { modelHook } from "../../src/policy/model/index.js";
import type { PolicyContext } from "../../src/policy/hooks.js";

vi.mock("@builderforce/run-policy", async (original) => {
  const policy = await original<typeof import("@builderforce/run-policy")>();
  return { ...policy, nextTurn: vi.fn(policy.nextTurn) };
});

it("regression: a prepared turn keeps the role it budgeted, with a single routing decision", async () => {
  vi.mocked(nextTurn).mockClear();
  for (const [tools, finalTurn, role] of [[[], false, "chat"], [[{}], false, "plan"], [[], true, "plan"]] as const) {
    const ctx = { state: { model: initialRunPolicy(), forceToolChoice: "required" }, policy: {}, tools, finalTurn } as unknown as PolicyContext;
    const decision = await modelHook.resolve(ctx);
    const fields = modelHook.turnFields?.(ctx, decision);
    expect(decision?.role).toBe(role);
    expect(fields).toEqual({ role, phase: "plan", toolChoice: "required" });
  }
  expect(nextTurn).toHaveBeenCalledTimes(3);
});
