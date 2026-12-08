import { describe, expect, it } from "vitest";
import { readFailureKind } from "./policyReadFailure";

/** A `WorkspaceParkedError`, structurally: the classifier reads `code` and `park.reason`, never the class. */
const parked = (reason?: string) => Object.assign(new Error("parked"), { code: "workspace_parked", ...(reason ? { park: { reason } } : {}) });

describe("readFailureKind: a parked workspace", () => {
  it("unreachable park is an outage, so the last-known snapshot governs", () => {
    expect(readFailureKind(parked("unreachable"))).toBe("unreachable");
  });
  it("editor_key_required park is a refusal", () => {
    expect(readFailureKind(parked("editor_key_required"))).toBe("refused");
  });
  it("regression: a sign_in_required park is a refusal - a stale snapshot must not paper over an expired session", () => {
    expect(readFailureKind(parked("sign_in_required"))).toBe("refused");
  });
  it("an unexpected-answer park is other (strict)", () => {
    expect(readFailureKind(parked("invalid_response"))).toBe("other");
  });
  it("a park with no recorded reason is other", () => {
    expect(readFailureKind(parked())).toBe("other");
  });
  it("is found through a cause chain", () => {
    expect(readFailureKind(new Error("wrapped", { cause: parked("unreachable") }))).toBe("unreachable");
  });
  it("regression: ordinary classification is unchanged", () => {
    expect(readFailureKind(new TypeError("fetch failed"))).toBe("unreachable");
    expect(readFailureKind(Object.assign(new Error("x"), { status: 403 }))).toBe("refused");
    expect(readFailureKind(new Error("boom"))).toBe("other");
  });
});
