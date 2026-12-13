import { describe, expect, it } from "vitest";
import { isReviewRole, roleMayEdit, staffDelegation } from "./modelRoles.js";

describe("staffDelegation", () => {
  it("runs the slice as the named agent when it holds the delivery role", () => {
    expect(staffDelegation({ name: "Ada", roleKeys: ["developer"] }, "code")).toEqual({ kind: "as-agent" });
    expect(staffDelegation({ name: "Quinn", roleKeys: ["qa-tester"] }, "verify")).toEqual({ kind: "as-agent" });
  });

  it("runs a mismatched slice as an on-demand role persona instead of refusing it", () => {
    // Chat #134: "John Coder" held no developer key, the fan-out was refused, nothing ran.
    const s = staffDelegation({ name: "John Coder", roleKeys: [] }, "code");
    expect(s.kind).toBe("on-demand");
    if (s.kind !== "on-demand") return;
    expect(s.persona.name).toBe("Developer");
    expect(s.note).toContain("not attributed to John Coder");
    expect(s.note).toContain("builtin_cloud_agents_create");
    const qa = staffDelegation({ name: "Ada", roleKeys: ["developer"] }, "verify");
    expect(qa.kind === "on-demand" && qa.persona.name).toBe("QA Tester");
    const reviewer = staffDelegation({ name: "Ada", roleKeys: ["developer"] }, "review");
    expect(reviewer.kind === "on-demand" && reviewer.persona.name).toBe("QA Tester");
  });

  it("leaves open slices (explore, plan, chat) to any teammate", () => {
    for (const role of ["explore", "plan", "chat"] as const) {
      expect(staffDelegation({ name: "Pam", roleKeys: ["product-manager"] }, role)).toEqual({ kind: "as-agent" });
    }
  });

  it("does not filter when the host cannot tell the agent's roles", () => {
    expect(staffDelegation({ name: "Ada" }, "code")).toEqual({ kind: "as-agent" });
  });
});

describe("roleMayEdit", () => {
  it("lets only code and utility slices change files", () => {
    expect(roleMayEdit("code")).toBe(true);
    expect(roleMayEdit("utility")).toBe(true);
    for (const role of ["review", "verify", "plan", "explore", "bogus", undefined]) expect(roleMayEdit(role)).toBe(false);
  });
});

describe("isReviewRole", () => {
  it("regression: review and verify review another's work; no editing, planning or unknown role does", () => {
    expect(isReviewRole("review")).toBe(true);
    expect(isReviewRole("verify")).toBe(true);
    for (const role of ["code", "utility", "plan", "explore", "chat", "bogus", undefined, 7]) expect(isReviewRole(role)).toBe(false);
  });
});
