import { describe, expect, it, vi } from "vitest";
import type { LintScan } from "./scanLint";
import { coverageSummaryLine, coverageSummaryLines, lintFailureText, lintProjectsLines, SCAN_LIMIT, type ScanText } from "./scanReport";

const text: ScanText = {
  eslintMissing: (w) => `missing ${w}`,
  eslintTimeout: (w, s) => `timeout ${w} ${s}`,
  eslintFailed: (w, d) => `failed ${w} ${d}`,
  eslintJson: (w) => `json ${w}`,
  eslintCleared: (n) => `cleared ${n}`,
  eslintFindings: (n, shown) => `findings ${n}/${shown}`,
  fixAvailable: (d) => `fix ${d}`,
  saveFirst: "save first",
  fixAction: "apply",
  unavailable: (what) => `unavailable ${what}`,
  coverageBranches: (name, c, t) => `${name} ${c}/${t}`,
  coverageNone: "no coverage",
  stopped: "stopped",
};

const withFix: LintScan = { files: [{ filePath: "/r/a.ts", messages: [{ ruleId: "semi", message: "semicolon", line: 2, fix: true }] }] };
const clean: LintScan = { files: [{ filePath: "/r/a.ts", messages: [] }] };
const base = { text, projects: ["/r"], where: (p: string) => p, relative: (f: string) => f.replace("/r/", ""), hasUnsavedChanges: () => false };

describe("lintFailureText", () => {
  it("words every failure kind with the project", () => {
    expect(lintFailureText(text, { kind: "missing" }, "web")).toBe("missing web");
    expect(lintFailureText(text, { kind: "timeout", seconds: 9 }, "web")).toBe("timeout web 9");
    expect(lintFailureText(text, { kind: "failed", detail: "x" }, "web")).toBe("failed web x");
    expect(lintFailureText(text, { kind: "json" }, "web")).toBe("json web");
  });
});

describe("lintProjectsLines", () => {
  it("lists findings and offers the fix without applying it", async () => {
    const run = vi.fn(async () => withFix);
    const out = await lintProjectsLines({ ...base, fix: false, run });
    expect(out).toEqual({ lines: ["findings 1/1", "fix a.ts:2 · semi · semicolon"], offerFix: true });
    expect(run.mock.calls.map((c) => c[1])).toEqual([false]);
  });
  it("applies fixes, rechecks read-only, and reports what cleared", async () => {
    const run = vi.fn().mockResolvedValueOnce(withFix).mockResolvedValueOnce(clean).mockResolvedValueOnce(clean);
    const out = await lintProjectsLines({ ...base, fix: true, run });
    expect(out.lines).toEqual(["cleared 1", "findings 0/0"]);
    expect(out.offerFix).toBe(false);
    expect(run.mock.calls.map((c) => c[1])).toEqual([false, true, false]);
  });
  it("regression: unsaved edits refuse the fix before anything is written", async () => {
    const run = vi.fn(async () => withFix);
    const out = await lintProjectsLines({ ...base, fix: true, run, hasUnsavedChanges: () => true });
    expect(out.refused).toBe("save first");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("regression: a project whose ESLint cannot run says why and the scan goes on", async () => {
    const run = vi.fn(async (project: string): Promise<LintScan> => (project === "/a" ? { error: { kind: "missing" } } : clean));
    const out = await lintProjectsLines({ ...base, projects: ["/a", "/b"], fix: false, run });
    expect(out.lines).toEqual(["missing /a", "findings 0/0"]);
  });
  it("regression: once the signal aborts no further project runs, and the reply says it was stopped once", async () => {
    const controller = new AbortController();
    const run = vi.fn(async (project: string): Promise<LintScan> => {
      if (project === "/a") controller.abort();
      return clean;
    });
    const out = await lintProjectsLines({ ...base, projects: ["/a", "/b", "/c"], fix: false, run, signal: controller.signal });
    expect(run.mock.calls.map((c) => c[0])).toEqual(["/a"]);
    expect(out).toEqual({ lines: ["stopped"], offerFix: false });
  });
  it("caps the listed findings", async () => {
    const many: LintScan = { files: [{ filePath: "/r/a.ts", messages: Array.from({ length: SCAN_LIMIT + 5 }, (_, i) => ({ ruleId: "r", message: `m${i}` })) }] };
    const out = await lintProjectsLines({ ...base, fix: false, run: async () => many });
    expect(out.lines[0]).toBe(`findings ${SCAN_LIMIT + 5}/${SCAN_LIMIT}`);
    expect(out.lines).toHaveLength(SCAN_LIMIT + 1);
  });
});

describe("coverage summaries", () => {
  const summary = (total: number, covered: number): string => JSON.stringify({ total: { branches: { total, covered } } });
  it("reads covered/total branches", () => {
    expect(coverageSummaryLine(text, "web/coverage-summary.json", summary(10, 7))).toBe("web/coverage-summary.json 7/10");
  });
  it("regression: unreadable, malformed or impossible counts are Unavailable, never a number", () => {
    for (const raw of [undefined, "nope", "{}", summary(2, 3), summary(-1, 0), JSON.stringify({ total: { branches: { total: 1.5, covered: 1 } } })]) {
      expect(coverageSummaryLine(text, "c.json", raw), String(raw)).toBe("unavailable c.json");
    }
  });
  it("says so when there are none", () => {
    expect(coverageSummaryLines(text, [])).toEqual(["no coverage"]);
    expect(coverageSummaryLines(text, [{ name: "a", raw: summary(1, 1) }])).toEqual(["a 1/1"]);
  });
});
