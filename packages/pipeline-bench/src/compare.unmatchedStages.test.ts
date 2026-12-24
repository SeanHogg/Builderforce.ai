import { describe, expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { compareReports, type BenchReportFile } from "./compare.js";
import { buildReport } from "./report.js";
import type { WorkflowOperation, WorkflowStage } from "@builderforce/agent-run";

type Step = [WorkflowStage, WorkflowOperation | undefined, number];

/** One cell (`a` / cloud) whose every repeat ran `steps`. */
function report(steps: Step[], repeats = 3): BenchReportFile {
  return buildReport("replay", Array.from({ length: repeats }, () => ({ run: benchRun({ promptId: "a", surface: "cloud", workflow: spans(steps) }), drift: [] })));
}

describe("regression: compareReports lists a stage on one side only instead of dropping it", () => {
  it("names each one-sided stage with the side that has it", () => {
    const before = report([["start", undefined, 5], ["kernel", "model_request", 40]]);
    const after = report([["start", undefined, 5], ["finish", "close_out", 2]]);
    const result = compareReports(before, after);
    expect(result.unmatchedStages).toEqual(expect.arrayContaining([
      { promptId: "a", surface: "cloud", stage: "kernel:model_request", side: "before" },
      { promptId: "a", surface: "cloud", stage: "finish:close_out", side: "after" },
    ]));
    // The paired stage is still read; a one-sided one never becomes an effect.
    expect(result.stageEffects.map((e) => e.stage)).toContain("start");
    expect(result.stageEffects.map((e) => e.stage)).not.toContain("kernel:model_request");
    expect(result.stageEffects.map((e) => e.stage)).not.toContain("finish:close_out");
  });

  it("is empty when every stage pairs", () => {
    const steps: Step[] = [["start", undefined, 5], ["kernel", "model_request", 40]];
    expect(compareReports(report(steps), report(steps)).unmatchedStages).toEqual([]);
  });
});
