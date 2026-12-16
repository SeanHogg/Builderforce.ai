import { describe, expect, it } from "vitest";
import { benchRun } from "./benchRun.test-util.js";
import { buildReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";

describe("first-token source in the report", () => {
  it("regression: the cell keeps how each repeat stamped its first token, once per source", () => {
    const records = [
      { run: benchRun({ firstTokenMs: 20, firstTokenSource: "stream" }), drift: [] },
      { run: benchRun({ firstTokenMs: 30, firstTokenSource: "stream" }), drift: [] },
      { run: benchRun({ firstTokenMs: 90, firstTokenSource: "completion" }), drift: [] },
    ];
    const [cell] = buildReport("replay", records).cells;
    expect(cell!.firstTokenBySource?.map((c) => c.source)).toEqual(["stream", "completion"]);
  });

  it("regression: the markdown shows the source next to the first-token p50 / p95", () => {
    const report = buildReport("replay", [{ run: benchRun({ firstTokenMs: 20, firstTokenSource: "completion" }), drift: [] }]);
    expect(renderMarkdown(report, [], [])).toContain("| 20 / 20 (completion) |");
  });

  it("leaves a cell with no first token unlabelled", () => {
    const report = buildReport("replay", [{ run: benchRun(), drift: [] }]);
    expect(report.cells[0]!.firstTokenBySource).toBeUndefined();
    expect(report.cells[0]!.firstTokenMs).toBeUndefined();
  });

  it("regression: repeats that mix stream and completion clocks are not pooled: p50 / p95 per source, no pooled firstTokenMs", () => {
    const records = [
      { run: benchRun({ firstTokenMs: 120, firstTokenSource: "stream" }), drift: [] },
      { run: benchRun({ firstTokenMs: 300, firstTokenSource: "completion" }), drift: [] },
      { run: benchRun({ firstTokenMs: 180, firstTokenSource: "stream" }), drift: [] },
      { run: benchRun({ firstTokenMs: 310, firstTokenSource: "completion" }), drift: [] },
    ];
    const report = buildReport("replay", records);
    const [cell] = report.cells;
    expect(cell!.firstTokenMs).toBeUndefined();
    expect(cell!.firstTokenBySource).toEqual([
      { source: "stream", ms: { p50: expect.any(Number), p95: expect.any(Number) } },
      { source: "completion", ms: { p50: expect.any(Number), p95: expect.any(Number) } },
    ]);
    const stream = cell!.firstTokenBySource![0]!.ms;
    const completion = cell!.firstTokenBySource![1]!.ms;
    for (const v of [stream.p50, stream.p95]) {
      expect(v).toBeGreaterThanOrEqual(120);
      expect(v).toBeLessThanOrEqual(180);
    }
    for (const v of [completion.p50, completion.p95]) {
      expect(v).toBeGreaterThanOrEqual(300);
      expect(v).toBeLessThanOrEqual(310);
    }
    const md = renderMarkdown(report, [], []);
    expect(md).toContain(`${Math.round(stream.p50)} / ${Math.round(stream.p95)} (stream) · ${Math.round(completion.p50)} / ${Math.round(completion.p95)} (completion)`);
  });

  it("regression: repeats all on one clock keep a single firstTokenMs equal to that clock's distribution", () => {
    const records = [
      { run: benchRun({ firstTokenMs: 40, firstTokenSource: "stream" }), drift: [] },
      { run: benchRun({ firstTokenMs: 60, firstTokenSource: "stream" }), drift: [] },
    ];
    const [cell] = buildReport("replay", records).cells;
    expect(cell!.firstTokenMs).toEqual(cell!.firstTokenBySource![0]!.ms);
  });
});
