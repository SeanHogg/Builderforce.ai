import { expect, it } from "vitest";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import { workforceBenchDriver } from "./benchDriver.js";

it("regression: Stop in a workforce model call lands cancelled without a run error", async () => {
  const controller = new AbortController();
  const model = scriptedBenchModel();
  model.decorateTransport = () => ({ complete: async () => {
    controller.abort();
    throw new DOMException("Aborted", "AbortError");
  } });
  const result = await workforceBenchDriver.start(BENCH_READ_ONLY_PROMPT, model, controller.signal);
  expect(result.error).toBeUndefined();
  expect(result.workflow.some(m => m.stage === "settle" && m.status === "cancelled")).toBe(true);
});
