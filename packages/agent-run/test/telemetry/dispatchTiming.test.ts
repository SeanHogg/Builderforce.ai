import { expect, it } from "vitest";
import { dispatchCall } from "../../src/runTurn.js";
import { freshState } from "../../src/runState.js";
import { createWorkflowReader } from "../../src/telemetry/workflowReader.js";
import { workflowMetricOf } from "../../src/telemetry/workflowMetrics.js";
import type { RunPorts } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

it("regression: the bench reader retains dispatch duration by tool without arguments or arbitrary labels", async () => {
  const events = createWorkflowReader();
  const ports = { events } as unknown as RunPorts;
  const watch = { hasInterrupt: () => false, onInterrupt: () => () => undefined };
  for (const name of ["read_file", "bad/label"]) {
    const raw = { id: "1", name, arguments: "private payload" };
    await dispatchCall({ task: TEST_TASK, policy: TEST_POLICY, ports }, freshState(TEST_POLICY),
      { id: raw.id, name, args: {}, raw, malformed: true }, watch);
  }
  const spans = events.spans();
  expect(spans).toHaveLength(2);
  expect(spans[0]).toMatchObject({ stage: "dispatch", tool: "read_file", status: "failed", durationMs: expect.any(Number) });
  expect(spans[1]).not.toHaveProperty("tool");
  expect(JSON.stringify(spans)).not.toContain("private payload");
  expect(workflowMetricOf({ ...spans[0], stage: "kernel" })).not.toHaveProperty("tool");
});
