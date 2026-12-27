import { describe, expect, it } from "vitest";
import { ENGINEERING_STANDARDS } from "@builderforce/agent-tools/standards";
import { buildStandardsLedger, type StandardsLedgerRow } from "@builderforce/agent-tools/run-delta";
import { benchRun } from "./benchRun.test-util.js";
import { buildReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";
import { cellStandardsFails, failedStandardIds } from "./standardsFails.js";

const row = (id: string, verdict: StandardsLedgerRow["verdict"], at: string[] = []): StandardsLedgerRow => ({ id, verdict, at });

describe("failedStandardIds", () => {
  it("keeps only the rows whose verdict is fail, in ledger order", () => {
    const ledger = [row("dry", "fail", ["a.ts:1"]), row("layers", "pass"), row("one-system", "pending"), row("i18n", "n/a"), row("catch-reports", "fail", ["b.ts:2"])];
    expect(failedStandardIds(ledger)).toEqual(["dry", "catch-reports"]);
  });
});

describe("cellStandardsFails", () => {
  it("is undefined when no repeat carried a ledger", () => {
    expect(cellStandardsFails([{}, {}])).toBeUndefined();
  });

  it("counts every standard failed in any repeat once, first-seen order", () => {
    const fails = cellStandardsFails([
      { standards: [row("dry", "fail"), row("layers", "pass")] },
      {},
      { standards: [row("layers", "fail"), row("dry", "fail")] },
    ]);
    expect(fails).toEqual({ standardsFails: 2, standardsFailed: ["dry", "layers"] });
  });

  it("reads a ledger run-delta built from the one registry", () => {
    const ledger = buildStandardsLedger({
      standards: ENGINEERING_STANDARDS,
      findings: [{ ruleId: "catch-swallowed", files: ["src/x.ts"], line: 4 }],
      changedFiles: ["src/x.ts"],
    });
    expect(cellStandardsFails([{ standards: ledger }])?.standardsFailed).toContain("catch-reports");
  });
});

describe("standards fails in the report", () => {
  it("regression: a cell with a failing standard reports its count and ids", () => {
    const report = buildReport("replay", [
      { run: benchRun({ standards: [row("dry", "fail", ["a.ts:1"]), row("layers", "pass")] }), drift: [] },
      { run: benchRun({ standards: [row("catch-reports", "fail", ["b.ts:2"])] }), drift: [] },
    ]);
    const [cell] = report.cells;
    expect(cell!.standardsFails).toBe(2);
    expect(cell!.standardsFailed).toEqual(["dry", "catch-reports"]);
    expect(renderMarkdown(report, [], [])).toContain("| 2 (dry, catch-reports) |");
  });

  it("regression: a cell whose ledger fails nothing reports 0", () => {
    const report = buildReport("replay", [{ run: benchRun({ standards: [row("dry", "pass"), row("one-system", "pending")] }), drift: [] }]);
    expect(report.cells[0]!.standardsFails).toBe(0);
    expect(report.cells[0]!.standardsFailed).toEqual([]);
    expect(renderMarkdown(report, [], [])).toMatch(/unrecorded \| 0 \|\n/);
  });

  it("regression: a record written before the field existed still parses and reports no count", () => {
    const stored = JSON.parse(JSON.stringify({ run: benchRun(), drift: [] })) as Parameters<typeof buildReport>[1][number];
    const report = buildReport("replay", [stored]);
    expect(report.cells[0]).not.toHaveProperty("standardsFails");
    expect(report.cells[0]).not.toHaveProperty("standardsFailed");
    expect(renderMarkdown(report, [], [])).toMatch(/unrecorded \| — \|\n/);
  });
});
