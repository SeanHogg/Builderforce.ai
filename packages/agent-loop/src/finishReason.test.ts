import { describe, expect, it } from "vitest";
import { completionInterruption, turnInterruption } from "./finishReason.js";

describe("completionInterruption (the ONE reading every transport shares)", () => {
  it("regression: tokens at the ceiling with `tool_calls` are truncated (the 2026-12-23 Canvas turns)", () => {
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 3_200, maxTokens: 3_200 })).toBe("truncated");
  });

  it("regression: an explicit `stop` / `end_turn` at the ceiling is believed — not truncated", () => {
    for (const finishReason of ["stop", "STOP", "end_turn", "stop_sequence"]) {
      expect(completionInterruption({ finishReason, completionTokens: 3_200, maxTokens: 3_200 })).toBeNull();
    }
  });

  it("regression: tokens clearly PAST the ceiling prove it was not enforced — not truncated", () => {
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 9_000, maxTokens: 3_200 })).toBeNull();
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 3_202, maxTokens: 3_200 })).toBeNull();
    // One token of slack: an engine that counts a trailing end token past the limit was still cut at it.
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 3_201, maxTokens: 3_200 })).toBe("truncated");
    // The vendor's own word still wins whatever the count.
    expect(completionInterruption({ finishReason: "length", completionTokens: 9_000, maxTokens: 3_200 })).toBe("truncated");
  });

  it("keeps the vendor's own interruption first, and needs both numbers to infer one", () => {
    expect(completionInterruption({ finishReason: "MALFORMED_FUNCTION_CALL", completionTokens: 3_200, maxTokens: 3_200 })).toBe("malformed-tool-call");
    expect(completionInterruption({ finishReason: "length" })).toBe("truncated");
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 3_199, maxTokens: 3_200 })).toBeNull();
    expect(completionInterruption({ finishReason: "tool_calls", completionTokens: 3_200 })).toBeNull();
    expect(completionInterruption({ finishReason: null, maxTokens: 3_200 })).toBeNull();
    expect(completionInterruption({ finishReason: null, completionTokens: 3_200, maxTokens: 3_200 })).toBe("truncated");
  });

  it("reads every vendor spelling of the ceiling", () => {
    for (const reason of ["length", "max_tokens", "MAX_TOKENS", "model_length", "output-limit"]) expect(turnInterruption(reason)).toBe("truncated");
  });
});
