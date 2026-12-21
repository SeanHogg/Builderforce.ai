import { expect, it } from "vitest";
import { benchPrompt, span } from "./benchRun.test-util.js";
import { runBenchDriver } from "./driverKit.js";
import { cellReport } from "./report.js";
import { reportsStopped } from "./fingerprint.js";

it("regression: Stop latency excludes read-back and never stands in for proof that a host stopped", async () => {
  const control = new AbortController();
  let now = 100;
  const run = await runBenchDriver("test", benchPrompt(), control.signal, () => ({
    stop() { now += 3; },
    async run() {
      now += 17;
      control.abort();
      now += 4;
      return { outcomeText: "" };
    },
    async readSpans() { now += 300; },
  }), { now: () => now });
  expect(run.endToEndMs).toBe(24);
  expect(run.stopToSettleMs).toBe(7);
  expect(reportsStopped(run)).toBe(false);
  expect(cellReport([{ run, drift: [] }]).userStopMs).toEqual({ p50: 7, p95: 7 });
  run.workflow.push(span("finish", "user_stop", 2, 117));
  expect(cellReport([{ run, drift: [] }]).userStopMs).toEqual({ p50: 2, p95: 2 });
});
