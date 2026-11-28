import { describe, expect, it } from "vitest";
import { runFileName, type KnowledgeFiles } from "@builderforce/agent-tools/knowledge";
import type { Finding, ReviewReport } from "@seanhogg/builderforce-memory/knowledge";
import type { KnowledgeStoredRun } from "../knowledgeProtocol";
import { trackRun } from "./reviewRuns";
import { FILES_PER_UNIT, HALF, scoreOfFindings, WEIGHT } from "./reviewScore";

const finding = (kind: string, severity: Finding["severity"]): Finding => ({ kind, severity, message: kind, path: "a.ts" }) as unknown as Finding;
const repeat = (n: number, kind: string, severity: Finding["severity"]): Finding[] => Array.from({ length: n }, (_, i) => finding(`${kind}${i}`, severity));
const reportOf = (extracted: number): ReviewReport => ({ rootId: "r", extracted, judged: 0, extractErrors: 0, failures: [], aborted: false, durationMs: 1 }) as unknown as ReviewReport;

describe("scoreOfFindings", () => {
  it("is 100 with no findings", () => {
    expect(scoreOfFindings([], 40)).toEqual({ maintainability: 100, missing: 0 });
  });

  it("reads 50 at HALF penalty for a small root (one size unit or fewer)", () => {
    const findings = repeat(Math.round(HALF / WEIGHT.error), "e", "error"); // 12.5 errors ≈ HALF; use exact below
    const exact = Array.from({ length: 20 }, (_, i) => finding(`w${i}`, "warn")).slice(0, Math.round(HALF / WEIGHT.warn));
    expect(scoreOfFindings(exact, 40).maintainability).toBe(50);
    expect(scoreOfFindings(exact, FILES_PER_UNIT).maintainability).toBe(50);
    expect(scoreOfFindings(findings, 40).maintainability).toBeLessThan(55);
  });

  it("does not punish a big root for being big: the same findings per file score the same", () => {
    const small = repeat(10, "e", "error");
    const large = repeat(100, "e", "error");
    expect(scoreOfFindings(small, FILES_PER_UNIT).maintainability).toBe(scoreOfFindings(large, 10 * FILES_PER_UNIT).maintainability);
    // ...while the same findings in a bigger root read better than in a small one.
    expect(scoreOfFindings(small, 10 * FILES_PER_UNIT).maintainability).toBeGreaterThan(scoreOfFindings(small, FILES_PER_UNIT).maintainability);
  });

  it("gives notes no weight, and counts a note's kind among neither the penalty nor the failing fundamentals", () => {
    expect(scoreOfFindings(repeat(500, "n", "info"), 40)).toEqual({ maintainability: 100, missing: 0 });
  });

  it("counts distinct failing kinds once", () => {
    expect(scoreOfFindings([finding("a", "warn"), finding("a", "error"), finding("b", "warn"), finding("c", "info")], 40).missing).toBe(2);
  });
});

function memoryFiles(): KnowledgeFiles & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    read: async (name) => files.get(name),
    write: async (name, text) => { files.set(name, text); },
    remove: async (name) => { files.delete(name); },
    list: async (folder) => [...files.keys()].filter((k) => k.startsWith(`${folder}/`)).map((k) => k.slice(folder.length + 1)),
  };
}

describe("a finished run's score", () => {
  it("is posted AFTER done: the run goes out without it, then again (same id) with it, and the kept record carries it", async () => {
    const files = memoryFiles();
    const posted: KnowledgeStoredRun[] = [];
    let release!: (f: Finding[]) => void;
    const findings = new Promise<Finding[]>((resolve) => { release = resolve; });
    const tracker = trackRun({ rootId: "r", request: {}, files, post: (r) => posted.push(r), replica: async () => undefined, findings: () => findings });

    await tracker.finish("done", reportOf(100)); // returns while the findings are still being read
    const done = posted.at(-1)!;
    expect(done).toMatchObject({ id: tracker.id, outcome: "done" });
    expect(done.maintainability).toBeUndefined();

    release(repeat(2, "e", "error"));
    await tracker.scored();
    const scored = posted.at(-1)!;
    expect(scored.id).toBe(tracker.id);
    expect(scored).toMatchObject({ outcome: "done", ...scoreOfFindings(repeat(2, "e", "error"), 100) });
    expect(posted.filter((r) => r.outcome === "done")).toHaveLength(2);
    const kept = JSON.parse(files.files.get(runFileName(tracker.id))!) as KnowledgeStoredRun;
    expect(kept.maintainability).toBe(scored.maintainability);
  });

  it("is reported, and the run stays unscored, when the findings cannot be read", async () => {
    const posted: KnowledgeStoredRun[] = [];
    const errors: unknown[] = [];
    const boom = new Error("graph");
    const tracker = trackRun({
      rootId: "r", request: {}, files: memoryFiles(), post: (r) => posted.push(r), replica: async () => undefined,
      findings: () => Promise.reject(boom), onScoreError: (e) => errors.push(e),
    });
    await tracker.finish("done", reportOf(10));
    await tracker.scored();
    expect(errors).toEqual([boom]);
    expect(posted.at(-1)!.maintainability).toBeUndefined();
  });

  it("is not read for a stopped run", async () => {
    let read = false;
    const tracker = trackRun({ rootId: "r", request: {}, files: memoryFiles(), post: () => undefined, replica: async () => undefined, findings: async () => { read = true; return []; } });
    await tracker.finish("stopped");
    await tracker.scored();
    expect(read).toBe(false);
  });
});
