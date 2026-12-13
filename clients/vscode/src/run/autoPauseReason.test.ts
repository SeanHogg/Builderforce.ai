import { describe, expect, it } from "vitest";
import { autoPauseReasonOf, withAutoPauseReason } from "./autoPauseReason";

const pending = { name: "run_command", args: { command: "git reset --hard" } };

describe("withAutoPauseReason", () => {
  it("puts the host's reason on the pending confirm, leaving its other fields", () => {
    expect(withAutoPauseReason({ ...pending, evidence: "ok" }, "still asks")).toEqual({ ...pending, evidence: "ok", autoPauseReason: "still asks" });
  });

  it("regression: with no reason the pending confirm is the SAME object, carrying no reason key", () => {
    expect(withAutoPauseReason(pending, undefined)).toBe(pending);
    expect(withAutoPauseReason(pending, "")).toBe(pending);
    expect("autoPauseReason" in (withAutoPauseReason(pending, undefined) ?? {})).toBe(false);
  });

  it("no pending confirm stays none", () => {
    expect(withAutoPauseReason(null, "still asks")).toBeNull();
  });
});

describe("autoPauseReasonOf", () => {
  it("reads the reason a pending confirm carries", () => {
    expect(autoPauseReasonOf({ ...pending, autoPauseReason: "still asks" } as never)).toBe("still asks");
  });

  it("regression: a card with no reason (an ordinary approval) has none, whatever the Auto switch says", () => {
    expect(autoPauseReasonOf(pending)).toBeUndefined();
    expect(autoPauseReasonOf(null)).toBeUndefined();
    expect(autoPauseReasonOf(undefined)).toBeUndefined();
    expect(autoPauseReasonOf({ ...pending, autoPauseReason: "" } as never)).toBeUndefined();
    expect(autoPauseReasonOf({ ...pending, autoPauseReason: 7 } as never)).toBeUndefined();
  });
});
