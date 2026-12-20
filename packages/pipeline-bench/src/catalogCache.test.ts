import { expect, it } from "vitest";
import { benchRun, span } from "./benchRun.test-util.js";
import { buildReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";

it("regression: cold and untagged catalog times cannot inflate the hit p95", () => {
  const records = [0, 1, 1, undefined].map((cacheHit, i) => ({
    drift: [],
    run: benchRun({ workflow: [{
      ...span("surface", "host_tool_catalog", [300, 2, 4, 500][i]!, 0),
      ...(cacheHit === undefined ? {} : { counters: { cacheHit } }),
    }] }),
  }));
  const report = buildReport("replay", records);
  expect(report.cells[0]?.catalogCache).toEqual({
    hits: 2, misses: 1, hitMs: { p50: 2, p95: 4 }, missMs: { p50: 300, p95: 300 },
  });
  expect(renderMarkdown(report, [], [])).toContain("2 hits (2 / 4) · 1 misses (300 / 300)");
});
