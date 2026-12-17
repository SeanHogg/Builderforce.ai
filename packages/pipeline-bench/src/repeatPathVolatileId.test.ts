import { describe, expect, it } from "vitest";
import { repeatPathFindings, VOLATILE_VALUE_FIELDS, type ConsistencyRules } from "./consistency.js";
import type { Fingerprint } from "./contract.js";
import { findingId, ratchetFindings, type KnownFinding } from "./knownFindings.js";

const rules: ConsistencyRules = { comparedHelpers: [], surfaces: {}, surfaceOwners: {}, owners: { dispatch: "kernelToolHooks.ts", finish: "openRun.ts" } };
const fp = (path: string[]): Fingerprint => ({ surface: "vscode", promptId: "stop-midrun", path, helpers: {}, toolSequence: [], modelTurns: {}, accepted: true });

describe("repeatPath finding id holds no values", () => {
  it("regression: a repeatPath id is prompt | surface | field, without the diverging steps", () => {
    expect(VOLATILE_VALUE_FIELDS.has("repeatPath")).toBe(true);
    const [finding] = repeatPathFindings([fp(["start", "dispatch:governance_check"]), fp(["start", "finish:user_stop"])], rules);
    expect(finding).toMatchObject({ expected: "dispatch:governance_check", actual: "finish:user_stop" });
    expect(findingId(finding!)).toBe("stop-midrun | vscode | repeatPath");
  });

  it("regression: two runs diverging at different steps match the same known finding, and it is not closed", () => {
    // Run 50080372798 (the baseline) diverged at governance_check vs user_stop; run 50084042037 at user_stop vs model_request.
    const baselineRun = repeatPathFindings([fp(["start", "dispatch:governance_check"]), fp(["start", "finish:user_stop"])], rules);
    const laterRun = repeatPathFindings([fp(["start", "finish:user_stop"]), fp(["start", "finish:user_stop"]), fp(["start", "finish:user_stop"]), fp(["start", "kernel:model_request"])], rules);
    expect(laterRun[0]).toMatchObject({ expected: "finish:user_stop", actual: "kernel:model_request" });
    const known: KnownFinding[] = [{ id: findingId(baselineRun[0]!), divergence: "D5", note: "seeded random" }];
    const ratchet = ratchetFindings(laterRun, known);
    expect(ratchet.unknown).toEqual([]);
    expect(ratchet.known).toEqual(laterRun);
    expect(ratchet.closed).toEqual([]);
  });

  it("regression: a non-volatile field keeps its values in the id", () => {
    const pathFinding = { surface: "vscode", prompt: "stop-midrun", field: "path", expected: "a", actual: "b", divergesAt: "x" };
    expect(findingId(pathFinding)).toBe("stop-midrun | vscode | path | a | b");
  });
});
