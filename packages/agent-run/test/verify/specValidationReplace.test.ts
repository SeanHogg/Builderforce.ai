/**
 * regression: the spec validation is REPLACED on every change, never written in place, so a yielded checkpoint that shares the
 * live state's `specValidation` object keeps reading what it saved.
 */
import { describe, expect, it } from "vitest";
import { freshState } from "../../src/runState.js";
import { observeSpecCheck, specValidationRetry, type SpecValidationState } from "../../src/policy/verify/specValidation.js";
import { TEST_POLICY } from "../support/policyContext.js";

describe("regression: spec validation writes replace the slice", () => {
  it("a finished background check moves out of pending on a new object; the saved one is untouched", () => {
    const state = freshState(TEST_POLICY);
    const saved: SpecValidationState = { pending: { "job-1": { command: "pnpm test", cwd: "." } } };
    state.specValidation = saved;
    const json = JSON.stringify(saved);

    observeSpecCheck(state, { id: "c1", name: "command_status", args: { id: "job-1" } }, { id: "job-1", status: "exited", exitCode: 0 }, undefined, true);

    expect(state.specValidation).not.toBe(saved);
    expect(state.specValidation?.completed).toEqual([{ command: "pnpm test", cwd: ".", exitCode: 0 }]);
    expect(state.specValidation?.pending).toEqual({});
    expect(JSON.stringify(saved)).toBe(json);
  });

  it("the one retry prompt is recorded on a new object", () => {
    const state = freshState(TEST_POLICY);
    const saved: SpecValidationState = {};
    state.specValidation = saved;

    expect(specValidationRetry(state)).toContain("PRD validation is unverified");
    expect(state.specValidation).toEqual({ prompted: true });
    expect(saved).toEqual({});
  });
});
