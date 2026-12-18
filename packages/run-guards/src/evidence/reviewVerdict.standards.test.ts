/** The resolution-only cap and the standards rubric (engineering-standards §2.3): a standard failed again keeps blocking. */
import { describe, expect, it } from "vitest";
import { applyReviewRoundCap, MAX_BLOCKING_REVIEW_ROUNDS, type ReviewVerdict } from "./reviewVerdict.js";

const base = { reviewerModel: "r", diffHash: "h" } as const;

describe("applyReviewRoundCap with standards fails", () => {
  it("regression: at a capped round, a standard that failed last round and fails again (reworded) stays blocking", () => {
    const prior = ["whole-scope: consumer not wired (src/a.ts:12)"];
    const verdict: ReviewVerdict = {
      ...base, verdict: "changes_requested",
      findings: ["whole-scope: still half-wired (src/a.ts:40)", "one-system: second logger (src/l.ts:2)"],
      standards: [
        { id: "whole-scope", verdict: "fail", note: "still half-wired", at: "src/a.ts:40" },
        { id: "one-system", verdict: "fail", note: "second logger", at: "src/l.ts:2" },
      ],
      unresolvedPrior: [],
    };
    const capped = applyReviewRoundCap(verdict, prior, MAX_BLOCKING_REVIEW_ROUNDS);
    expect(capped.verdict).toBe("changes_requested");
    expect(capped.findings).toEqual(["whole-scope: still half-wired (src/a.ts:40)"]);
    expect(capped.advisories).toEqual(["one-system: second logger (src/l.ts:2)"]);
  });

  it("regression: before the cap a standards fail blocks unchanged", () => {
    const verdict: ReviewVerdict = {
      ...base, verdict: "changes_requested", findings: ["one-system"], standards: [{ id: "one-system", verdict: "fail" }],
    };
    expect(applyReviewRoundCap(verdict, [], 1)).toBe(verdict);
  });
});
