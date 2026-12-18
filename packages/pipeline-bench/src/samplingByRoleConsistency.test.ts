/**
 * How `helpers.samplingByRole` is compared across surfaces (pipeline-bench D4): role by role, over the roles each surface ran.
 * Which roles a surface ran is `modelTurns`' finding, so a role only one side ran is not a sampling finding; a role both sides
 * ran with different temperatures is.
 */
import { describe, expect, it } from "vitest";
import type { Fingerprint } from "./contract.js";
import { compareFingerprints, HELPER_COMPARATORS, sharedKeysComparator, wholeValueComparator, type ConsistencyRules } from "./consistency.js";

const rules: ConsistencyRules = {
  comparedHelpers: ["samplingByRole"],
  surfaces: { vscode: { ownOperations: [], allowedHelpers: [] }, cloud: { ownOperations: [], allowedHelpers: [] }, canvas: { ownOperations: [], allowedHelpers: [] } },
  surfaceOwners: {},
  owners: { samplingByRole: "packages/agent-run/src/policy/model/sampling.ts" },
};

const fp = (surface: string, samplingByRole: Record<string, number | number[]> | undefined): Fingerprint => ({
  surface, promptId: "single-edit", path: ["start"], helpers: { samplingByRole }, toolSequence: [], modelTurns: { code: 1 }, accepted: true,
});

const samplingFindings = (fps: Fingerprint[]) => compareFingerprints(fps, rules).filter((f) => f.field === "helpers.samplingByRole");

describe("helpers.samplingByRole consistency", () => {
  it("regression: a role only one side ran is not a sampling finding (vscode's review turns, a child lane's missing code role)", () => {
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0, review: 0 }), fp("cloud", { code: 0.2, plan: 0 })])).toEqual([]);
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0 }), fp("cloud", { plan: 0 })])).toEqual([]);
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0, review: 0 }), fp("cloud", { code: 0.2, plan: 0 }), fp("canvas", { plan: 0 })])).toEqual([]);
  });

  it("regression: a role both sides ran with a different temperature is a finding, named over the surface's own roles", () => {
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0, review: 0 }), fp("cloud", { code: 0.2, plan: 0 }), fp("canvas", { code: 0.3, plan: 0 })])).toEqual([{
      surface: "canvas", prompt: "single-edit", field: "helpers.samplingByRole",
      expected: '{"code":0.2,"plan":0}', actual: '{"code":0.3,"plan":0}', divergesAt: "packages/agent-run/src/policy/model/sampling.ts",
    }]);
  });

  it("regression: a role whose turns disagreed within one run is still a finding", () => {
    expect(samplingFindings([fp("vscode", { plan: 0 }), fp("cloud", { plan: 0 }), fp("canvas", { plan: [0, 0.5] })]).map((f) => f.surface)).toEqual(["canvas"]);
  });

  it("regression: identical maps are no finding", () => {
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0 }), fp("cloud", { code: 0.2, plan: 0 }), fp("canvas", { code: 0.2, plan: 0 })])).toEqual([]);
  });

  it("regression: a surface that reports no sampling while another does is a finding (D4: every transport sends sampling)", () => {
    expect(samplingFindings([fp("vscode", { code: 0.2, plan: 0 }), fp("cloud", undefined)])).toEqual([{
      surface: "cloud", prompt: "single-edit", field: "helpers.samplingByRole",
      expected: '{"code":0.2,"plan":0}', actual: "null", divergesAt: "packages/agent-run/src/policy/model/sampling.ts",
    }]);
  });

  it("regression: no surface reporting sampling is no finding", () => {
    expect(samplingFindings([fp("vscode", undefined), fp("cloud", undefined)])).toEqual([]);
  });
});

describe("field comparators", () => {
  it("regression: samplingByRole is judged per shared role, every other helper by whole value", () => {
    expect(HELPER_COMPARATORS.samplingByRole).toBe(sharedKeysComparator);
    expect(HELPER_COMPARATORS.toolRanker).toBeUndefined();
  });

  it("regression: the whole-value comparator still names a surface whose map only adds a key", () => {
    expect(wholeValueComparator([{ a: 1 }, { a: 1 }, { a: 1, b: 2 }])).toEqual([undefined, undefined, { expected: '{"a":1}', actual: '{"a":1,"b":2}' }]);
  });

  it("regression: the shared-keys comparator takes each key's reference from the surfaces that reported it, ties to the first", () => {
    expect(sharedKeysComparator([{ a: 1 }, { a: 2, b: 3 }, { b: 3 }])).toEqual([undefined, { expected: '{"a":1,"b":3}', actual: '{"a":2,"b":3}' }, undefined]);
  });
});
