import { expect, it } from "vitest";
import { benchRun, span } from "./benchRun.test-util.js";
import { cellReport } from "./report.js";

it("regression: a close-out attempt is not a saved model turn and duplicate observations count once", () => {
  const attempt = span("finish", "close_out", 1, 100);
  const saved = { ...attempt, counters: { modelTurnsAvoided: 1 } };
  const report = (workflow: typeof attempt[]) => cellReport([{ run: benchRun({ workflow }), drift: [] }]);
  expect(report([attempt]).finishTurnsAvoided).toBeUndefined();
  expect(report([{ ...saved, status: "blocked" }]).finishTurnsAvoided).toBeUndefined();
  expect(report([saved, saved]).finishTurnsAvoided).toEqual({ p50: 1, p95: 1 });
});
