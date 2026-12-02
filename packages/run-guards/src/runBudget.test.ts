/**
 * AE-11 - the ONE run budget verdict cloud and IDE share: a run at its cost, token or wall-clock limit is exhausted
 * with a typed `budget_exhausted` blocker built through `createRunBlocker`; a run inside every limit is ok.
 */
import { describe, expect, it } from "vitest";
import { evaluateRunBudget, isRunBlockerKind, RUN_BLOCKER_KINDS, type RunBudgetAxis } from "./index.js";

const CAP = 1_000;

describe("evaluateRunBudget", () => {
  it("is ok inside every limit and with no limits at all", () => {
    expect(evaluateRunBudget({ spendMillicents: CAP - 1, tokens: CAP - 1, elapsedMs: CAP - 1 }, { maxSpendMillicents: CAP, maxTokens: CAP, maxWallClockMs: CAP })).toEqual({ ok: true });
    expect(evaluateRunBudget({ spendMillicents: 9e9, tokens: 9e9, elapsedMs: 9e9 }, {})).toEqual({ ok: true });
    expect(evaluateRunBudget({ spendMillicents: 9e9, tokens: 9e9, elapsedMs: 9e9 }, { maxSpendMillicents: null, maxTokens: null, maxWallClockMs: null })).toEqual({ ok: true });
  });

  const cases: Array<[RunBudgetAxis, Parameters<typeof evaluateRunBudget>[0], Parameters<typeof evaluateRunBudget>[1]]> = [
    ["spend", { spendMillicents: CAP }, { maxSpendMillicents: CAP }],
    ["tokens", { spendMillicents: 0, tokens: CAP }, { maxTokens: CAP }],
    ["wall_clock", { spendMillicents: 0, elapsedMs: CAP }, { maxWallClockMs: CAP }],
  ];

  it.each(cases)("stops at the %s limit with a typed budget_exhausted blocker", (axis, usage, limits) => {
    const verdict = evaluateRunBudget(usage, limits);
    expect(verdict).toMatchObject({ ok: false, exhausted: axis, used: CAP, cap: CAP, blocker: { kind: "budget_exhausted" } });
    if (verdict.ok) throw new Error("expected an exhausted verdict");
    expect(isRunBlockerKind(verdict.blocker.kind)).toBe(true);
    expect(verdict.blocker.evidence).toContain(`${axis} used ${CAP} of ${CAP}`);
    expect(verdict.blocker.reason.length).toBeGreaterThan(0);
    expect(verdict.blocker.nextAction.length).toBeGreaterThan(0);
    expect(Object.isFrozen(verdict.blocker)).toBe(true);
  });

  it("fails closed on a zero cap and reports spend before tokens before wall-clock", () => {
    expect(evaluateRunBudget({ spendMillicents: 0, elapsedMs: 0 }, { maxWallClockMs: 0 })).toMatchObject({ ok: false, exhausted: "wall_clock" });
    const all = { maxSpendMillicents: CAP, maxTokens: CAP, maxWallClockMs: CAP };
    expect(evaluateRunBudget({ spendMillicents: CAP, tokens: CAP, elapsedMs: CAP }, all)).toMatchObject({ exhausted: "spend" });
    expect(evaluateRunBudget({ spendMillicents: 0, tokens: CAP, elapsedMs: CAP }, all)).toMatchObject({ exhausted: "tokens" });
  });

  it("names its kind from the one closed set, not a redeclared one", () => {
    expect(RUN_BLOCKER_KINDS).toContain("budget_exhausted");
  });
});
