import { describe, expect, it } from "vitest";
import { benchRun, spans } from "./benchRun.test-util.js";
import { checkBudgets, MIN_STAGE_SLACK_MS, updatedBaseline, type Baseline } from "./baseline.js";
import { buildReport } from "./report.js";

const prior: Baseline = { schemaVersion: 1, headroom: 0.25, defaults: {}, prompts: {} };

/** A replay report of one read-only run: a single `route` stage of `routeMs`, 2 model turns, `inputTokens` prompt tokens. */
const report = (routeMs: number, inputTokens = 100) => buildReport("replay", [{
  run: benchRun({ workflow: spans([["route", undefined, routeMs]]), usage: { inputTokens, outputTokens: 10, cacheReadTokens: 0 } }), drift: [],
}]);

const rewritten = (routeMs: number, inputTokens?: number) => updatedBaseline(report(routeMs, inputTokens), prior).prompts["read-only"]!;

describe("updatedBaseline stage minimum slack", () => {
  it("regression: a 0 ms stage gets a 15 ms budget, not a 0 ms one", () => {
    expect(MIN_STAGE_SLACK_MS).toBe(15);
    expect(rewritten(0).stages?.route).toEqual({ p50Ms: 15 });
  });

  it("regression: a 4 ms stage gets 19 ms (the slack beats 25%)", () => {
    expect(rewritten(4).stages?.route).toEqual({ p50Ms: 19 });
  });

  it("regression: a 200 ms stage gets 250 ms (the percentage beats the slack)", () => {
    expect(rewritten(200).stages?.route).toEqual({ p50Ms: 250 });
  });

  it("regression: prompt tokens per turn keep the percentage-only headroom", () => {
    // 2000 input tokens over the run's 2 model turns = 1000 per turn.
    expect(rewritten(0, 2000).maxPromptTokensPerTurn).toBe(1250);
  });

  it("regression: a 1 ms jitter over a 0 ms recorded stage does not breach the rewritten baseline", () => {
    const next = updatedBaseline(report(0), prior);
    expect(checkBudgets(report(1), next)).toEqual([]);
  });
});
