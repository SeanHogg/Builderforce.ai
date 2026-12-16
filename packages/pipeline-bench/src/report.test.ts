import { describe, expect, it } from "vitest";
import { benchRun, span, spans } from "./benchRun.test-util.js";
import { buildReport, cellReport, stageSamples, stageTotals, wasteOf } from "./report.js";
import { markdownTable, renderMarkdown } from "./reportMarkdown.js";

describe("stageTotals", () => {
  it("sums each stage and each operation across its spans, ignoring openings", () => {
    const metrics = spans([["kernel", "model_request", 4], ["kernel", "model_request", 6], ["route", undefined, 2]]);
    const opening = { ...span("grade", undefined, 9, 99_999), status: "running" as const };
    const totals = stageTotals([...metrics, opening]);
    expect(totals.get("kernel:model_request")?.ms).toBe(10);
    expect(totals.get("route")?.ms).toBe(2);
    expect(totals.has("grade")).toBe(false);
  });
});

describe("stageSamples", () => {
  it("reports p50/p95 per stage over repeats, in pipeline order", () => {
    const runs = [10, 20, 30].map((ms) => benchRun({ workflow: spans([["finish", "close_out", 1], ["route", undefined, ms]]) }));
    const samples = stageSamples(runs);
    expect(samples.map((s) => s.operation ?? s.stage)).toEqual(["route", "close_out"]);
    expect(samples[0]).toMatchObject({ samples: [10, 20, 30], p50: 20, p95: 30 });
  });
});

describe("wasteOf", () => {
  it("reads re-reads, retries, compactions and fallbacks from the outcome row, aborted turns from spans, guard blocks from calls", () => {
    const cancelled = { ...span("kernel", "model_request", 1, 5), status: "cancelled" as const };
    const run = benchRun({
      workflow: [cancelled],
      toolCalls: [{ ordinal: 0, name: "read", blocked: true }],
      outcomeRow: { entryPoint: "bench", steps: 1, toolCalls: 1, toolErrors: 0, compactions: 2, stallRecoveries: 1, escalations: 1, verify: "not-run", terminalStatus: "done", coveredReadStubs: 3, shellFileReads: 1, degraded: true },
    });
    expect(wasteOf(run)).toEqual({ reReads: 4, retries: 1, abortedTurns: 1, compactions: 2, fallbacks: 2, guardBlocks: 1 });
  });
});

describe("cellReport", () => {
  it("derives the whole-run metrics: overhead, turns, tokens per turn, cache share, drift", () => {
    const cell = cellReport([
      { run: benchRun({ endToEndMs: 100, modelMs: 70, firstTokenMs: 20 }), drift: [{ turn: "0", hash: "a", recorded: "a" }, { turn: "1", hash: "b", recorded: "x" }] },
      { run: benchRun({ endToEndMs: 200, modelMs: 150 }), drift: [{ turn: "0", hash: "a" }] },
    ]);
    expect(cell.repeats).toBe(2);
    expect(cell.overheadMs).toEqual({ p50: 30, p95: 50 });
    expect(cell.firstTokenMs).toEqual({ p50: 20, p95: 20 });
    expect(cell.modelTurns).toEqual({ p50: 2, p95: 2 });
    expect(cell.promptTokensPerTurn.p95).toBe(50);
    expect(cell.cacheReadShare).toBe(0.5);
    expect(cell.answeredWithoutModel).toBe(false);
    expect(cell.drift).toEqual({ changed: 1, unrecorded: 1 });
  });

  it("marks a prompt answered without a model when every repeat was answered by the prefetch gate", () => {
    const run = benchRun({ workflow: spans([["outcome", "answered_prefetch", 3]]), modelTurns: {}, toolCalls: [] });
    expect(cellReport([{ run, drift: [] }]).answeredWithoutModel).toBe(true);
  });

  it("reports Stop latency from the user_stop span", () => {
    const run = benchRun({ workflow: spans([["finish", "user_stop", 120]]) });
    expect(cellReport([{ run, drift: [] }]).userStopMs).toEqual({ p50: 120, p95: 120 });
  });
});

describe("buildReport + renderMarkdown", () => {
  it("groups by (prompt, surface) and renders a summary, findings, budget and stage tables", () => {
    const report = buildReport("replay", [
      { run: benchRun({ surface: "cloud" }), drift: [] },
      { run: benchRun({ surface: "vscode" }), drift: [] },
      { run: benchRun({ surface: "cloud" }), drift: [] },
    ]);
    expect(report.cells.map((c) => `${c.surface}:${c.repeats}`)).toEqual(["cloud:2", "vscode:1"]);
    const md = renderMarkdown(report, [], [{ promptId: "read-only", surface: "cloud", metric: "route p95 ms", budget: 5, measured: 9 }]);
    expect(md).toContain("# Pipeline bench (replay)");
    expect(md).toContain("No findings");
    expect(md).toContain("| read-only | cloud | route p95 ms | 5 | 9 |");
    expect(md).toContain("## read-only · vscode");
  });
});

describe("markdownTable", () => {
  it("escapes pipes inside cells", () => {
    expect(markdownTable(["a"], [["x|y"]])).toBe("| a |\n| --- |\n| x\\|y |");
  });
});
