import { describe, expect, it, vi } from "vitest";
import { ANALYZER_TOOLS, type AnalyzerResult, type RunDelta } from "@builderforce/agent-tools/run-delta";
import type { PreparedDelta } from "../preparedPorts";
import type { PreparedAnalyzers } from "./repoAnalyzers";
import type { RunContext } from "./sideContext";

vi.mock("../../host/hostLog", () => ({ hostLog: vi.fn() }));
const session = vi.hoisted(() => ({ ctx: undefined as unknown, fail: undefined as Error | undefined }));
vi.mock("./sideContext", () => ({
  runContextOf: async () => {
    if (session.fail) throw session.fail;
    return session.ctx;
  },
}));

const { keepDuplicates, measureDuplicates, withDuplicates } = await import("./duplicatesPort");
const { DUPLICATES_BUDGET_MS, MIN_DUPLICATES_BUDGET_MS, RECOMPUTE_HEADROOM_MS, duplicatesBudgetMs } = await import("./duplicatesTier");
const { measureSession } = await import("../sessionMeasure");
const { failedTier } = await import("./l3Phase");

const SLUGIFY = [
  "export function slugify(input: string): string {",
  "  const parts = input.toLowerCase().split(/[^a-z0-9]+/);",
  "  const kept: string[] = [];",
  "  for (const part of parts) {",
  "    if (part.length === 0) continue;",
  "    kept.push(part);",
  "  }",
  "  const joined = kept.join('-');",
  "  if (joined.length > 60) return joined.slice(0, 60);",
  "  return joined;",
  "}",
  "",
].join("\n");
const TREE: Record<string, string> = { "pkg/package.json": "{}", "pkg/src/a.ts": SLUGIFY, "pkg/src/b.ts": SLUGIFY };

const row = (tool: string, status: AnalyzerResult["status"] = "ok", reason?: string): AnalyzerResult =>
  ({ tool, version: "1", status, findings: [], ...(reason ? { reason } : {}) });
const dup = (status: AnalyzerResult["status"] = "ok", reason?: string) => row(ANALYZER_TOOLS.duplicates, status, reason);

const preparedOf = (...paths: string[]): PreparedDelta =>
  ({ input: { files: paths.map((path) => ({ path, attribution: "in-run" })) }, texts: { before: [], after: [] } }) as unknown as PreparedDelta;

function useTree(): void {
  session.fail = undefined;
  session.ctx = { universe: Object.keys(TREE), ignored: [], textOf: async (_side: string, rel: string) => TREE[rel] } as unknown as RunContext;
}

describe("keepDuplicates", () => {
  it("replaces the tier's duplicates row on each side with the measured one, keeping every other row", () => {
    const tier: PreparedAnalyzers = { before: [row("knip"), dup("failed", "timeout")], after: [row("knip"), dup("failed", "timeout")] };
    const from: PreparedAnalyzers = { before: [dup("ok")], after: [dup("ok")] };
    const out = keepDuplicates(tier, from);
    expect(out.before.map((r) => [r.tool, r.status])).toEqual([["knip", "ok"], [ANALYZER_TOOLS.duplicates, "ok"]]);
    expect(out.after.map((r) => [r.tool, r.status])).toEqual([["knip", "ok"], [ANALYZER_TOOLS.duplicates, "ok"]]);
  });

  it("a side without a measured duplicates row keeps its own", () => {
    const tier: PreparedAnalyzers = { before: [dup("failed", "timeout")], after: [dup("failed", "timeout")] };
    const out = keepDuplicates(tier, { before: [], after: [dup("ok")] });
    expect(out.before[0]!.status).toBe("failed");
    expect(out.after[0]!.status).toBe("ok");
  });

  it("is pure: the inputs are not changed", () => {
    const tier: PreparedAnalyzers = { before: [row("knip")], after: [row("knip")] };
    keepDuplicates(tier, { before: [dup()], after: [dup()] });
    expect(tier.before).toHaveLength(1);
  });
});

describe("measureDuplicates", () => {
  it("measures both sides over the in-run files: one duplicates row per side", async () => {
    useTree();
    const out = await measureDuplicates("/r", preparedOf("pkg/src/a.ts"), new AbortController().signal, vi.fn());
    expect(out.before).toHaveLength(1);
    expect(out.after).toHaveLength(1);
    expect(out.after[0]!.tool).toBe(ANALYZER_TOOLS.duplicates);
    expect(out.after[0]!.status).toBe("ok");
    expect(out.after[0]!.findings.length).toBeGreaterThan(0);
  });

  it("never rejects: a context that cannot be read is reported and is a failed duplicates row, not zero findings", async () => {
    useTree();
    const boom = new Error("git down");
    session.fail = boom;
    const onError = vi.fn();
    const out = await measureDuplicates("/r", preparedOf("pkg/src/a.ts"), new AbortController().signal, onError);
    session.fail = undefined;
    expect(onError).toHaveBeenCalledWith(boom);
    expect(out.after.every((r) => r.tool === ANALYZER_TOOLS.duplicates && r.status === "failed")).toBe(true);
    expect(out.after.length).toBe(1);
  });
});

describe("duplicatesBudgetMs", () => {
  it("is the ceiling without a deadline (a run's phase 2)", () => {
    expect(duplicatesBudgetMs()).toBe(DUPLICATES_BUDGET_MS);
  });

  it("is the time left minus the recompute headroom", () => {
    expect(duplicatesBudgetMs(1_000_000 + 60_000, 1_000_000)).toBe(60_000 - RECOMPUTE_HEADROOM_MS);
  });

  it("regression: a 100 s session never gets the 120 s ceiling, so it lands before the session budget", () => {
    expect(duplicatesBudgetMs(100_000, 0)).toBeLessThan(100_000);
  });

  it("never exceeds the ceiling and never drops below the floor", () => {
    expect(duplicatesBudgetMs(10 * DUPLICATES_BUDGET_MS, 0)).toBe(DUPLICATES_BUDGET_MS);
    expect(duplicatesBudgetMs(50, 0)).toBe(MIN_DUPLICATES_BUDGET_MS);
    expect(duplicatesBudgetMs(0, 5_000)).toBe(MIN_DUPLICATES_BUDGET_MS);
  });
});

describe("withDuplicates", () => {
  it("merges the measured duplicates rows into what the tools return", async () => {
    useTree();
    const tools = vi.fn(async (): Promise<PreparedAnalyzers> => ({ before: [row("knip")], after: [row("knip"), dup("failed", "stale")] }));
    const out = await withDuplicates(tools, vi.fn())("/r", preparedOf("pkg/src/a.ts"), new AbortController().signal);
    const after = out.after.find((r) => r.tool === ANALYZER_TOOLS.duplicates)!;
    expect(after.status).toBe("ok");
    expect(out.after.some((r) => r.tool === "knip")).toBe(true);
    expect(out.after.filter((r) => r.tool === ANALYZER_TOOLS.duplicates)).toHaveLength(1);
  });

  it("a tool that throws is reported and failed; the duplicates measurement still lands", async () => {
    useTree();
    const onError = vi.fn();
    const boom = new Error("tool blew up");
    const out = await withDuplicates(async () => { throw boom; }, onError)("/r", preparedOf("pkg/src/a.ts"), new AbortController().signal);
    expect(onError).toHaveBeenCalledWith(boom);
    expect(out.after.find((r) => r.tool === ANALYZER_TOOLS.duplicates)!.status).toBe("ok");
    expect(out.after.filter((r) => r.tool !== ANALYZER_TOOLS.duplicates).every((r) => r.reason === "analyzer-threw")).toBe(true);
  });

  it("forwards the intent and the session deadline to the tools", async () => {
    useTree();
    const tools = vi.fn(async (): Promise<PreparedAnalyzers> => ({ before: [], after: [] }));
    const signal = new AbortController().signal;
    await withDuplicates(tools, vi.fn())("/r", preparedOf("pkg/src/a.ts"), signal, undefined, 12345);
    expect(tools).toHaveBeenCalledWith("/r", expect.anything(), signal, undefined, 12345);
  });
});

describe("measureSession duplicates under the session deadline", () => {
  it("regression: the duplicates row survives a session budget that runs out on the tools", async () => {
    useTree();
    const slowTools = (_root: string, _p: PreparedDelta, signal: AbortSignal) =>
      new Promise<PreparedAnalyzers>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("session_delta_aborted"))));
    const compute = vi.fn(async (p: PreparedDelta) => ({ runId: p.analyzers ? "final" : "static" }) as unknown as RunDelta);
    const out = await measureSession("/r", preparedOf("pkg/src/a.ts"), { compute, analyze: withDuplicates(slowTools, vi.fn()), onError: vi.fn() }, { budgetMs: 5 });
    expect(out.runId).toBe("final");
    const merged = compute.mock.calls[1]![0].analyzers!;
    expect(merged.after.find((r) => r.tool === ANALYZER_TOOLS.duplicates)!.status).toBe("ok");
    expect(merged.after.filter((r) => r.tool !== ANALYZER_TOOLS.duplicates).every((r) => r.reason === "timeout")).toBe(true);
    expect(failedTier("timeout").after.length).toBeGreaterThan(1);
  });

  it("regression: measureSession hands the tools its own deadline", async () => {
    const seen: Array<number | undefined> = [];
    const compute = vi.fn(async () => ({ runId: "x" }) as unknown as RunDelta);
    const before = Date.now();
    await measureSession("/r", preparedOf(), {
      compute, onError: vi.fn(),
      analyze: async (_r, _p, _s, _i, deadlineAt) => { seen.push(deadlineAt); return { before: [], after: [] }; },
    }, { budgetMs: 100_000 });
    expect(seen[0]).toBeGreaterThanOrEqual(before + 100_000);
    expect(seen[0]).toBeLessThanOrEqual(Date.now() + 100_000);
  });
});
