import { describe, expect, it } from "vitest";
import { clearedLint, ignoreGlobOf, parseLintReport, supportsConcurrencyFlag, type LintScan } from "./scanLint";

const files = (messages: string[]): LintScan => ({
  files: [{ filePath: "app.ts", messages: messages.map((message, line) => ({ ruleId: "lint-rule", message, line })) }],
});

describe("parseLintReport", () => {
  it("reads an ESLint JSON report", () => {
    const report = [{ filePath: "/a.ts", messages: [{ ruleId: "semi", message: "Missing semicolon.", line: 3, fix: { range: [1, 2], text: ";" } }] }];
    expect(parseLintReport(JSON.stringify(report))).toEqual({ files: report });
  });
  it("regression: output that is not a report is a json failure, never a clean scan", () => {
    for (const out of ["", "not json", "{}", "[1]", '[{"filePath":"a","messages":[{"ruleId":null}]}]']) {
      expect(parseLintReport(out), out).toEqual({ error: { kind: "json" } });
    }
  });
  it("an empty report has no files", () => {
    expect(parseLintReport("[]")).toEqual({ files: [] });
  });
});

describe("clearedLint", () => {
  it("regression: counts repeated findings separately and ignores line shifts", () => {
    expect(clearedLint(files(["x", "x", "y"]), files(["y", "x"]))).toBe(1);
  });
  it("regression: never counts a failed check or missing file as a repair", () => {
    expect(clearedLint(files(["x"]), { error: "config" })).toBeUndefined();
    expect(clearedLint(files(["x"]), { files: [] })).toBe(0);
    expect(clearedLint(files(["x"]), { files: [{ filePath: "app.ts", messages: [{ fatal: true, ruleId: null, message: "parse error" }] }] })).toBe(0);
  });
});

describe("ESLint argument helpers", () => {
  it("escapes glob metacharacters in a folder's ignore pattern", () => {
    expect(ignoreGlobOf("apps/[id]/(group)")).toBe("apps/\\[id\\]/\\(group\\)/**");
  });
  it("knows which ESLint accepts --concurrency", () => {
    expect(supportsConcurrencyFlag("9.34.0")).toBe(true);
    expect(supportsConcurrencyFlag("10.0.1")).toBe(true);
    expect(supportsConcurrencyFlag("9.33.9")).toBe(false);
    expect(supportsConcurrencyFlag(undefined)).toBe(false);
  });
});
