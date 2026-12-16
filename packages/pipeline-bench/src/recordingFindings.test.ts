/** A run's actual recording point is held to its surface's declared one (`surfaceProfile.json` `recording`, spec §6). */
import { describe, expect, it } from "vitest";
import type { Baseline } from "./baseline.js";
import { benchPrompt, benchRun } from "./benchRun.test-util.js";
import { analyze } from "./analyze.js";
import { recordingFindings, type ConsistencyRules } from "./consistency.js";

const rules: ConsistencyRules = {
  surfaces: {
    cloud: { ownOperations: [], allowedHelpers: [], recording: "auditRows" },
    "on-prem": { ownOperations: [], allowedHelpers: [] },
  },
  surfaceOwners: {}, comparedHelpers: [], owners: {},
};
const baseline: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: {}, prompts: {} };

describe("recordingFindings", () => {
  it("regression: a run recorded somewhere other than its surface declares is a recording finding, once per cell", () => {
    const runs = [benchRun({ surface: "cloud", recording: "events" }), benchRun({ surface: "cloud", recording: "events" })];
    expect(recordingFindings(runs, rules)).toEqual([{
      surface: "cloud", prompt: "read-only", field: "recording", expected: "auditRows", actual: "events",
      divergesAt: "src/surfaceProfile.json cloud.recording, or the cloud bench driver",
    }]);
  });

  it("regression: a surface that declares no recording point is held to the event stream", () => {
    expect(recordingFindings([benchRun({ surface: "on-prem", recording: "events" })], rules)).toEqual([]);
    expect(recordingFindings([benchRun({ surface: "on-prem", recording: "dispatcher" })], rules).map((f) => f.expected)).toEqual(["events"]);
  });

  it("regression: a run that carries no recording, or the declared one, is not a finding", () => {
    expect(recordingFindings([benchRun({ surface: "cloud" }), benchRun({ surface: "cloud", recording: "auditRows" })], rules)).toEqual([]);
  });

  it("regression: analyze reports it for a parity surface and not for a non-parity one", () => {
    const records = [{ run: benchRun({ surface: "cloud", recording: "events" as const }), drift: [] }];
    const verdict = analyze({ mode: "replay", records, prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud"] });
    expect(verdict.findings.filter((f) => f.field === "recording").map((f) => f.surface)).toEqual(["cloud"]);
    const reported = analyze({ mode: "replay", records, prompts: [benchPrompt()], rules, baseline, surfaces: ["cloud"], nonParity: new Set(["cloud"]) });
    expect(reported.findings.filter((f) => f.field === "recording")).toEqual([]);
  });
});
