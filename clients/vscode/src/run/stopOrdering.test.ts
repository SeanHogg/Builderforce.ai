import { expect, it } from "vitest";
import { beginWorkflowStage, type WorkflowMetric } from "@builderforce/agent-run";
import { createStopLatency } from "./stopLatency";

it("regression: Stop opens at the press between same-millisecond model and settle spans", () => {
  const rows: WorkflowMetric[] = [];
  const sink = { workflow: (metric: WorkflowMetric) => { if (metric.status === "running") rows.push(metric); } };
  const now = () => 7;
  let busy = true;
  const stop = createStopLatency({ sink: () => sink, busy: () => busy, now });
  const scope = { entryPoint: "vscode", step: 1 };
  const finish = beginWorkflowStage(sink, { ...scope, operation: "model_request" }, "kernel", now);
  stop.stopped(1);
  finish("cancelled");
  beginWorkflowStage(sink, scope, "settle", now)();
  busy = false;
  stop.changed();
  expect(rows.map(row => row.operation ?? row.stage)).toEqual(["model_request", "user_stop", "settle"]);
  expect(new Set(rows.map(row => row.id)).size).toBe(3);
});
