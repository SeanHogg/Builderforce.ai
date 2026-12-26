import { expect, it } from "vitest";
import { benchRun, span } from "./benchRun.test-util.js";
import { dispatchByTool } from "./report.js";

it("regression: group observed dispatches across repeats without counting guard time or missing durations", () => {
  const read = { ...span("dispatch", undefined, 3, 1), tool: "read_file" };
  const runs = [benchRun({ workflow: [
    read, { ...read, operation: "guard_check" }, { ...read, status: "running" },
    { ...read, durationMs: undefined }, span("dispatch", undefined, 7, 5),
  ] }), benchRun({ workflow: [read, { ...read, tool: "search_code", durationMs: 10 }] })];
  expect(dispatchByTool(runs)).toEqual([
    { tool: "search_code", calls: 1, totalMs: 10, p50: 10, p95: 10 },
    { tool: "read_file", calls: 2, totalMs: 6, p50: 3, p95: 3 },
  ]);
  expect(dispatchByTool([benchRun()])).toEqual([]);
});
