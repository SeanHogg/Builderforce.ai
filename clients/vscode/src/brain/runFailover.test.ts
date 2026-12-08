import { describe, expect, it } from "vitest";
import { runFailoverPolicy, runPickFallback } from "./runFailover";

const surface = { data: [{ id: "plan/m" }], byo: { models: [{ id: "or/a", vendor: "openrouter" }, { id: "or/b", vendor: "openrouter" }] } };
const on = (failoverModels: string[]) => ({ autoSelectOnFailover: true, failoverModels });

describe("regression: the run's pickFallbackModel comes from the funding policy (PRD 51 D3)", () => {
  it("a platform-funded run keeps the host's own selector; a strict one has none", () => {
    const policy = runFailoverPolicy({ model: "plan/m" }, surface, on([]));
    expect(policy.mode).toBe("internal");
    expect(runPickFallback(policy, { modelStrict: false }, null)).toBeTypeOf("function");
    expect(runPickFallback(policy, { modelStrict: true }, null)).toBeUndefined();
  });
  it("a picked own-account model has no fallback until the person opts in with a list", () => {
    expect(runPickFallback(runFailoverPolicy({ model: "or/a" }, surface, { autoSelectOnFailover: false, failoverModels: ["or/b"] }), { modelStrict: true }, null)).toBeUndefined();
    const pick = runPickFallback(runFailoverPolicy({ model: "or/a" }, surface, on(["or/b"])), { modelStrict: true }, null)!;
    expect(pick([])).toBe("or/b");
    expect(pick(["or/b"])).toBeUndefined();
  });
  it("the BYO pool stops unless opted in", () => {
    expect(runPickFallback(runFailoverPolicy({ routingMode: "byo_pool" }, surface, on([])), { modelStrict: false }, null)).toBeDefined();
    expect(runPickFallback(runFailoverPolicy({ routingMode: "byo_pool" }, surface, { autoSelectOnFailover: false, failoverModels: [] }), { modelStrict: false }, null)).toBeUndefined();
  });
});
