import { expect, it } from "vitest";
import { benchRun } from "./benchRun.test-util.js";
import { buildReport } from "./report.js";

it("regression: separate missing historical hashes from current repeat differences", () => {
  const first = { run: benchRun({ outcomeText: "fixed", verified: true }), drift: [{ turn: "main/0", hash: "a" }, { turn: "child:0/0", hash: "b" }] };
  const records = [
    first,
    { ...first, drift: first.drift.slice().reverse() },
    { run: benchRun({ outcomeText: "different", verified: false }), drift: [{ turn: "main/0", hash: "b" }] },
  ];
  const report = buildReport("replay", records);
  expect(report.cells[0]?.drift).toMatchObject({ changed: 0, unrecorded: 5 });
  expect(report.cells[0]).toMatchObject({ repeatChecks: {
    comparisons: 2, requestDifferences: 1, answerDifferences: 1, verificationDifferences: 1,
  } });
  expect(JSON.stringify(report)).not.toContain("different");
  expect(buildReport("replay", [first]).cells[0]).not.toHaveProperty("repeatChecks");
});

it("keeps unobserved requests and verification separate from measured agreement", () => {
  const record = { run: benchRun(), drift: [] };
  const [cell] = buildReport("replay", [record, record]).cells;
  expect(cell?.repeatChecks).toEqual({ comparisons: 1, answerDifferences: 0 });
});
