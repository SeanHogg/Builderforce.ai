import { describe, expect, it } from "vitest";
import { malformedCallOutcome, MALFORMED_CALL_RESULT, TRUNCATED_CALL_RESULT } from "./malformedCall.js";

describe("malformedCallOutcome", () => {
  it("regression: a cut-off call tells the model to SPLIT a file too long for one response, not to re-send it", () => {
    const outcome = malformedCallOutcome({ malformed: true }, true);
    expect(outcome).toEqual({ error: TRUNCATED_CALL_RESULT });
    expect(TRUNCATED_CALL_RESULT).toContain("A file too long for one response must be split");
    expect(TRUNCATED_CALL_RESULT).toContain("re-sending the same whole file will be cut off again");
  });

  it("keeps the re-encode answer for a call that was not cut off, and runs a well-formed call", () => {
    expect(malformedCallOutcome({ malformed: true }, false)).toEqual({ error: MALFORMED_CALL_RESULT });
    expect(malformedCallOutcome({ malformed: false }, true)).toBeNull();
  });
});
