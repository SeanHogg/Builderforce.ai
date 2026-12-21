import { expect, it } from "vitest";
import { benchRun } from "./benchRun.test-util.js";
import { consistencyRules, recordingFindings, type SurfaceProfile } from "./consistency.js";
import profile from "./surfaceProfile.json";

it("regression: the active worker suite requires event recording even on an empty trace", () => {
  const rules = consistencyRules(profile as SurfaceProfile, { comparedHelpers: [], owners: {} });
  const run = benchRun({ surface: "browser-worker", workflow: [], recording: "events" });
  expect(recordingFindings([run], rules)).toEqual([]);
  expect(recordingFindings([{ ...run, recording: "dispatcher" }], rules)).toMatchObject([{ field: "recording", expected: "events" }]);
});
