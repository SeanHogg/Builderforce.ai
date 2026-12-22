import { expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { buildReport } from "./report.js";
import { measuredSteps } from "./reportMarkdown.js";

it("regression: only retired budget keys are removed, absent spans stay unknown and zero is measured", () => {
  const report = buildReport("replay", [
    { run: benchRun({ workflow: spans([["route", undefined, 0], ["kernel", "model_request", 3], ["kernel", "model_request", 4]]) }), drift: [] },
    { run: benchRun({ workflow: spans([["kernel", "model_request", 10]]) }), drift: [] },
  ]);
  const table = measuredSteps(report, {
    schemaVersion: 1, headroom: 0.25, defaults: { "kernel:retired": { p50Ms: 1 } },
    prompts: { example: { stages: { retired: { p50Ms: 2 } } } },
  });
  expect(table).toContain("| route | Measured | 1 | 0 / 0 |");
  expect(table).toContain("| kernel:model_request | Measured | 2 | 7 / 10 |");
  expect(table).toContain("| finish:code_health | Not observed | 0 | n/a |");
  expect(table).toContain("| kernel:retired | Removed | 0 | n/a |");
  expect(table).toContain("| retired | Removed | 0 | n/a |");
});
