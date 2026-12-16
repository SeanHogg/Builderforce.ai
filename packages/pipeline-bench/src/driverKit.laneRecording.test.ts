/**
 * The kit's ONE spawn-index → lane mapping (`recorder.laneEvents`), and the recording point a run actually used, stamped on the
 * run as `recording` (pipeline-bench §4, driver kit rules).
 */
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchPrompt } from "./contract.js";
import { benchRecorder } from "./driverKit.js";

const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files.", fixture: "basic", surfaces: "all", accept: {}, expect: {} };
const dispatched = (tool: string): RunEvent => ({ kind: "tool.dispatched", step: 1, tool, ok: true, callId: tool, result: { ok: true } });

describe("recorder.laneEvents", () => {
  it("regression: an undefined spawn index records on the run's own lane, the n-th sub-agent's on child:<n>", async () => {
    const recorder = benchRecorder("test", PROMPT);
    await recorder.laneEvents(undefined).emit(dispatched("list_files"));
    await recorder.laneEvents({ emit: () => undefined }, 2).emit(dispatched("read_file"));
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "list_files" },
      { ordinal: 1, name: "read_file", lane: BENCH_LANES.child(2) },
    ]);
  });
});

describe("the run's recording stamp", () => {
  it("regression: a run whose event sink was bound is stamped `events`", () => {
    const recorder = benchRecorder("test", PROMPT);
    recorder.laneEvents(undefined, 0);
    expect(recorder.finish({ outcomeText: "" }).recording).toBe("events");
  });

  it("regression: a run recorded through the dispatcher fallback is stamped `dispatcher`", () => {
    const recorder = benchRecorder("test", PROMPT);
    recorder.wrapTool("list_files", () => "files");
    expect(recorder.finish({ outcomeText: "" }).recording).toBe("dispatcher");
  });

  it("regression: the event stream wins over the fallback, and a run that bound neither (the audit-row read-back) is not stamped", () => {
    const both = benchRecorder("test", PROMPT);
    both.wrapTool("list_files", () => "files");
    both.events(undefined);
    expect(both.finish({ outcomeText: "" }).recording).toBe("events");
    const readBack = benchRecorder("test", PROMPT);
    readBack.tool("list_files", false);
    expect(readBack.finish({ outcomeText: "" })).not.toHaveProperty("recording");
  });
});
