import { describe, expect, it } from "vitest";
import { repeatPathFindings, type ConsistencyRules } from "./consistency.js";
import type { BenchReport } from "./report.js";
import type { Fingerprint } from "./contract.js";
import { findingId, ratchetFindings } from "./knownFindings.js";
import { renderMarkdown } from "./reportMarkdown.js";

const rules: ConsistencyRules = { comparedHelpers: [], surfaces: {}, surfaceOwners: {}, owners: { opening: "runAgent.ts" } };
const fp = (path: string[]): Fingerprint => ({ surface: "cloud", promptId: "read-only", path, helpers: {}, toolSequence: [], modelTurns: {}, accepted: true });
const steady = ["start", "opening", "kernel:model_request"];
const strayed = ["start", "kernel:model_request"];

describe("repeatPath finding id", () => {
  it("regression: the same divergence in a different repeat keeps one id, so a known finding stays known", () => {
    const inSecond = repeatPathFindings([fp(steady), fp(strayed)], rules);
    const inFourth = repeatPathFindings([fp(steady), fp(steady), fp(steady), fp(strayed)], rules);
    expect(findingId(inSecond[0]!)).toBe(findingId(inFourth[0]!));
    expect(ratchetFindings(inFourth, [{ id: findingId(inSecond[0]!), divergence: "D5", note: "" }]).unknown).toEqual([]);
  });

  it("regression: the repeat index stays in the report text only", () => {
    const [finding] = repeatPathFindings([fp(steady), fp(steady), fp(strayed)], rules);
    expect(finding).toMatchObject({ actual: "kernel:model_request", detail: "repeat 2" });
    // The field name (`repeatPath`) is part of the id; the repeat INDEX (`repeat 2`) is not.
    expect(findingId(finding!)).not.toMatch(/repeat \d/);
    const report: BenchReport = { schemaVersion: 1, mode: "replay", cells: [] };
    expect(renderMarkdown(report, [finding!], [])).toContain("kernel:model_request (repeat 2)");
  });
});
