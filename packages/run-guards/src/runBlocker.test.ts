import { describe, expect, it } from "vitest";
import {
  AGENT_BLOCKER_KINDS,
  InvalidRunBlockerError,
  RUN_BLOCKER_DETAIL_MAX,
  RUN_BLOCKER_KINDS,
  RUN_BLOCKER_REASON_MAX,
  createRunBlocker,
  isRunBlockerKind,
} from "./index.js";

const SECRET = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const valid = { kind: "access_denied", reason: "The workspace refused the write.", evidence: "EACCES on src/a.ts", nextAction: "Grant write access." } as const;

describe("the typed run blocker (AE-08)", () => {
  it("declares one closed kind set that includes the host-owned budget_exhausted kind", () => {
    expect(RUN_BLOCKER_KINDS).toEqual(["access_denied", "missing_dependency", "environment_unavailable", "requirements_conflict", "budget_exhausted"]);
    expect(RUN_BLOCKER_KINDS.every(isRunBlockerKind)).toBe(true);
    expect(isRunBlockerKind("done")).toBe(false);
    expect(isRunBlockerKind("toString")).toBe(false);
  });

  it("offers an agent every kind except the ones a host owns", () => {
    expect(AGENT_BLOCKER_KINDS).toEqual(RUN_BLOCKER_KINDS.filter((kind) => kind !== "budget_exhausted"));
  });

  it("builds a trimmed, frozen blocker with kind, reason, evidence and next action", () => {
    const blocker = createRunBlocker({ ...valid, evidence: `  ${valid.evidence}  ` });
    expect(blocker).toEqual(valid);
    expect(Object.isFrozen(blocker)).toBe(true);
    expect(createRunBlocker({ ...valid, kind: "budget_exhausted" }).kind).toBe("budget_exhausted");
  });

  it("redacts a credential from every text field before the blocker exists", () => {
    const blocker = createRunBlocker({ kind: "access_denied", reason: `token ${SECRET} rejected`, evidence: `Authorization: Bearer ${SECRET}`, nextAction: `Rotate ${SECRET}` });
    expect(JSON.stringify(blocker)).not.toContain(SECRET);
    // Rebuilding a stored blocker is stable: redaction does not degrade an already-redacted value.
    expect(createRunBlocker(blocker)).toEqual(blocker);
  });

  it.each([
    ["an unknown kind", { ...valid, kind: "done" }],
    ["a missing kind", { ...valid, kind: undefined }],
    ["an empty reason", { ...valid, reason: "   " }],
    ["a non-string evidence", { ...valid, evidence: 42 }],
    ["an over-long reason", { ...valid, reason: "r".repeat(RUN_BLOCKER_REASON_MAX + 1) }],
    ["an over-long next action", { ...valid, nextAction: "n".repeat(RUN_BLOCKER_DETAIL_MAX + 1) }],
  ])("refuses %s", (_case, input) => {
    expect(() => createRunBlocker(input)).toThrow(InvalidRunBlockerError);
  });
});
