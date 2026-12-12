import { describe, expect, it } from "vitest";
import { clearedFindings, lintFailureDetail, lintFixable, lintTotal, MAX_FAILURE_DETAIL, parseLintReport } from "./scanLint";

describe("a report that carries true totals", () => {
  const reduced = JSON.stringify({ total: 900, fixable: true, files: [{ filePath: "a.ts", messages: [{ ruleId: "r", message: "m", line: 1, fix: false }] }] });

  it("is read with its totals; the listed findings are only the first ones", () => {
    const report = parseLintReport(reduced);
    expect(report).toMatchObject({ total: 900, fixable: true });
    if ("error" in report) throw new Error("expected a report");
    expect(lintTotal(report)).toBe(900);
    expect(lintFixable(report)).toBe(true);
  });

  it("regression: a complete ESLint report has no totals and counts what it lists", () => {
    const report = parseLintReport(JSON.stringify([{ filePath: "a.ts", messages: [{ ruleId: "r", message: "m", fix: {} }, { ruleId: "r", message: "n" }] }]));
    if ("error" in report) throw new Error("expected a report");
    expect(lintTotal(report)).toBe(2);
    expect(lintFixable(report)).toBe(true);
  });

  it("rejects a malformed or impossible report as json, never a clean scan", () => {
    for (const out of ['{"files":[],"total":-1}', '{"files":[]}', '{"total":1}', '{"files":[{"filePath":1,"messages":[]}],"total":1}', "null"]) {
      expect(parseLintReport(out), out).toEqual({ error: { kind: "json" } });
    }
  });
});

describe("clearedFindings", () => {
  const totals = (total: number) => ({ files: [], total });

  it("regression: totals compare, because a fixed file is simply absent from the reduced report", () => {
    expect(clearedFindings(totals(10), totals(4))).toBe(6);
    expect(clearedFindings(totals(3), totals(5))).toBe(0);
  });

  it("regression: a file that now has a fatal error (unparsable) cannot count as cleared, even when totals compare", () => {
    const message = (fatal: boolean) => ({ ruleId: fatal ? null : "r", message: "m", fatal });
    const before = { total: 3, files: [{ filePath: "a.ts", messages: [message(false), message(false)] }, { filePath: "b.ts", messages: [message(false)] }] };
    const after = { total: 1, files: [{ filePath: "a.ts", messages: [message(true)] }] };
    // a.ts's two findings vanished only because it no longer parses; b.ts's one finding really cleared.
    expect(clearedFindings(before, after)).toBe(1);
  });

  it("complete reports still compare per file, rule and message, and a failure proves nothing", () => {
    const file = (messages: string[]) => ({ files: [{ filePath: "a.ts", messages: messages.map((message) => ({ ruleId: "r", message })) }] });
    expect(clearedFindings(file(["x", "x", "y"]), file(["y", "x"]))).toBe(1);
    expect(clearedFindings(totals(3), { error: "config" })).toBeUndefined();
  });
});

describe("lintFailureDetail", () => {
  it("regression: keeps the START of a long failure, trimmed, in one shared length", () => {
    const long = `  ${"a".repeat(MAX_FAILURE_DETAIL)}tail  `;
    const detail = lintFailureDetail(long);
    expect(detail).toHaveLength(MAX_FAILURE_DETAIL);
    expect(detail.startsWith("a")).toBe(true);
    expect(detail.includes("tail")).toBe(false);
  });
});
