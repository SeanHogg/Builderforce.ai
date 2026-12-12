import { describe, expect, it } from "vitest";
import { SCAN_FORMATTER_SOURCE, SCAN_REPORT_CHARS } from "./scanFormatter";
import { parseLintReport } from "./scanLint";
import { lintProjectsLines, SCAN_LIMIT, type ScanText } from "./scanReport";

/** Run the formatter source the way ESLint loads it: a CommonJS module that exports the formatting function. */
function format(results: unknown): string {
  const module = { exports: {} as unknown };
  new Function("module", SCAN_FORMATTER_SOURCE)(module);
  return (module.exports as (r: unknown) => string)(results);
}

const result = (file: number, messages: number, extra: Record<string, unknown> = {}) => ({
  filePath: `/work/app/src/components/deeply/nested/folder/File${file}.tsx`,
  messages: Array.from({ length: messages }, (_, i) => ({
    ruleId: "@typescript-eslint/no-unused-vars", message: `'value${i}' is assigned a value but never used. Allowed unused vars must match /^_/u.`, line: i + 1, column: 1, severity: 2, ...extra,
  })),
  source: "x".repeat(500),
});

describe("the shared reduced ESLint formatter", () => {
  it("keeps only files with findings and reduces each message to what the scan shows", () => {
    const parsed = JSON.parse(format([result(1, 0), result(2, 1, { fix: { range: [0, 1], text: "" } })])) as { files: Array<{ messages: Array<Record<string, unknown>> }> };
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]!.messages[0]).toEqual({
      ruleId: "@typescript-eslint/no-unused-vars", message: expect.any(String), line: 1, fix: true, fatal: false,
    });
  });

  it("regression: a report far larger than the web shell's 16,000-character tail is ONE short line carrying the true totals", () => {
    const results = Array.from({ length: 400 }, (_, file) => result(file, 3, file === 399 ? { fix: { range: [0, 1], text: "" } } : {}));
    // ESLint's own json report of this would be hundreds of kilobytes.
    expect(JSON.stringify(results).length).toBeGreaterThan(16_000);
    const line = format(results);
    expect(line.includes("\n")).toBe(false);
    expect(line.length).toBeLessThan(SCAN_REPORT_CHARS + 1000);
    expect(line.length).toBeLessThan(16_000);
    const report = parseLintReport(line);
    expect(report).toMatchObject({ total: 1200, fixable: true });
    if ("error" in report) throw new Error("expected a report");
    expect(report.files.reduce((sum, file) => sum + file.messages.length, 0)).toBeLessThanOrEqual(SCAN_LIMIT);
  });

  it("regression: the reply still reports the TRUE number of findings, and a fix that exists past the cap is still offered", async () => {
    const text = new Proxy({}, { get: (_, name) => (...args: unknown[]) => `${String(name)}:${args.join("|")}` }) as unknown as ScanText;
    const results = Array.from({ length: 300 }, (_, file) => result(file, 2, file === 299 ? { fix: { range: [0, 1], text: "" } } : {}));
    const out = await lintProjectsLines({
      text, projects: ["."], fix: false, where: (p) => p, relative: (f) => f, hasUnsavedChanges: () => false,
      run: async () => parseLintReport(format(results)),
    });
    expect(out.lines[0]).toBe("eslintFindings:600|" + String(out.lines.length - 1));
    expect(out.offerFix).toBe(true);
  });

  it("an unfixed finding is never marked fixable", () => {
    expect(parseLintReport(format([result(1, 2)]))).toMatchObject({ total: 2, fixable: false });
  });
});
