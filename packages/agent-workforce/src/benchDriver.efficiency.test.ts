import { describe, expect, it } from "vitest";
import { CONFORMANCE_ANSWER } from "@builderforce/agent-run";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import { workforceBenchDriver } from "./benchDriver.js";

describe("the workforce bench driver's efficiency evidence", () => {
  it("regression: the settled outcome's evidence trace reaches the bench run, so the efficiency rules measure this host", async () => {
    const model = scriptedBenchModel([
      { content: "", toolCalls: [{ id: "c1", name: "list_files", arguments: "{}" }] },
      { content: CONFORMANCE_ANSWER },
    ]);
    const run = await workforceBenchDriver.start(BENCH_READ_ONLY_PROMPT, model, new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.trace).toBeDefined();
    expect(Array.isArray(run.trace!.spans)).toBe(true);
    expect(run.trace!.steps).toBeGreaterThanOrEqual(1);
  });
});
