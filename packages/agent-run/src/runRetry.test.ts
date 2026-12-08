import { describe, expect, it } from "vitest";
import { continuesTruncated, MAX_INTERRUPTED_RETRIES, nextRetry, type RetryFacts } from "./runRetry.js";

describe("nextRetry", () => {
  it("names a truncated turn as the first attempt", () => {
    const facts: RetryFacts = {};
    expect(nextRetry(facts, "truncated")).toEqual({ reason: "truncated", attempt: 1, max: MAX_INTERRUPTED_RETRIES });
  });

  it("names an unparseable call as malformed and counts consecutive interruptions", () => {
    const facts: RetryFacts = {};
    nextRetry(facts, "truncated");
    expect(nextRetry(facts, "malformed-tool-call")).toEqual({ reason: "malformed", attempt: 2, max: MAX_INTERRUPTED_RETRIES });
  });

  it("returns nothing for a turn that finished, and clears the count", () => {
    const facts: RetryFacts = {};
    nextRetry(facts, "truncated");
    expect(nextRetry(facts, undefined)).toBeUndefined();
    expect(nextRetry(facts, "truncated")?.attempt).toBe(1);
  });

  it("regression: continuesTruncated holds for a truncated turn within the max and stops past it", () => {
    const facts: RetryFacts = {};
    for (let i = 1; i <= MAX_INTERRUPTED_RETRIES; i += 1) {
      nextRetry(facts, "truncated");
      expect(continuesTruncated(facts, "truncated")).toBe(true);
    }
    nextRetry(facts, "truncated");
    expect(continuesTruncated(facts, "truncated")).toBe(false);
  });

  it("regression: continuesTruncated never holds for a malformed call or a finished turn, and a finished turn resets it", () => {
    const facts: RetryFacts = {};
    nextRetry(facts, "malformed-tool-call");
    expect(continuesTruncated(facts, "malformed-tool-call")).toBe(false);
    nextRetry(facts, undefined);
    expect(continuesTruncated(facts, undefined)).toBe(false);
    nextRetry(facts, "truncated");
    expect(continuesTruncated(facts, "truncated")).toBe(true);
  });

  it("still names an interruption past the max, so the trace shows every one", () => {
    const facts: RetryFacts = {};
    for (let i = 0; i < MAX_INTERRUPTED_RETRIES; i += 1) nextRetry(facts, "truncated");
    expect(nextRetry(facts, "truncated")?.attempt).toBe(MAX_INTERRUPTED_RETRIES + 1);
  });
});
