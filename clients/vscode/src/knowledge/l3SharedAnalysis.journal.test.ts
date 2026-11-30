import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Hooks = { onProgress?: (p: { done: number; total: number }) => void; signal?: AbortSignal };
const h = vi.hoisted(() => ({
  key: "abcdef0123456789|r|.|.|-|g" as string | null,
  tools: [{ name: "knip", version: "1", status: "complete" }] as Array<Record<string, unknown>>,
  gate: undefined as Promise<void> | undefined,
  hooks: undefined as unknown,
  fail: undefined as Error | undefined,
}));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/code/graph", () => ({ repoMapPort: {} }));
vi.mock("./l3Worker", () => ({
  runL3InWorker: vi.fn(async (_job: unknown, hooks: unknown) => {
    h.hooks = hooks;
    await h.gate;
    if (h.fail) throw h.fail;
    return { extracted: [], snapshot: { tools: h.tools }, edges: 1 };
  }),
}));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>()),
  workspaceAnalysisKey: async () => h.key,
}));

import { forgetSharedAnalyses, sharedAnalysis } from "./l3SharedAnalysis";
import { clearJournal, journalTail } from "./knowledgeJournal";

const job = { folderPath: "/ws", rootId: "r" };
const analysisLines = (): string[] => journalTail(50).filter((l) => l.includes(" analysis:"));
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  forgetSharedAnalyses(); clearJournal();
  h.key = "abcdef0123456789|r|.|.|-|g"; h.tools = [{ name: "knip", version: "1", status: "complete" }];
  h.gate = undefined; h.hooks = undefined; h.fail = undefined;
});
afterEach(() => { vi.useRealTimers(); });

describe("sharedAnalysis journal", () => {
  it("journals a first run with why=first-ask, the key's short sha and scope, and the outcome", async () => {
    await sharedAnalysis(job);
    const [line] = analysisLines();
    expect(line).toContain("rootId=r");
    expect(line).toContain("key=abcdef012345|r|.|.|-|g");
    expect(line).toContain("outcome=ran");
    expect(line).toContain("why=first-ask");
    expect(line).toMatch(/durationMs=\d+/);
  });

  it("a repeat ask of a kept result is a hit, with no why", async () => {
    await sharedAnalysis(job);
    await sharedAnalysis(job);
    const last = analysisLines().at(-1)!;
    expect(last).toContain("outcome=hit");
    expect(last).not.toContain("why=");
  });

  it("an ask made while the run is in flight is joined", async () => {
    let release!: () => void;
    h.gate = new Promise<void>((r) => { release = r; });
    const first = sharedAnalysis(job);
    await tick();
    const second = sharedAnalysis(job);
    await tick();
    release();
    await Promise.all([first, second]);
    expect(analysisLines().some((l) => l.includes("outcome=joined"))).toBe(true);
  });

  // regression: a re-review that ran the analysis again could not say why; a partial result expires and the same tree runs again.
  it("regression: a repeat analysis of an unchanged tree after a partial result says partial-expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    h.tools = [{ name: "knip", version: "1", status: "failed", error: "x" }];
    await sharedAnalysis(job);
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    await sharedAnalysis(job);
    const last = analysisLines().at(-1)!;
    expect(last).toContain("outcome=ran");
    expect(last).toContain("why=partial-expired");
  });

  // regression: a changed tree must be named as the reason, not confused with a cache problem.
  it("regression: a changed tree says tree-changed", async () => {
    await sharedAnalysis(job);
    h.key = "fedcba9876543210|r|.|.|-|g";
    await sharedAnalysis(job);
    expect(analysisLines().at(-1)!).toContain("why=tree-changed");
  });

  it("journals a failed run with its error", async () => {
    h.fail = new Error("worker died");
    await expect(sharedAnalysis(job)).rejects.toThrow("worker died");
    expect(analysisLines().at(-1)!).toContain('outcome=failed');
    expect(analysisLines().at(-1)!).toContain('error="worker died"');
  });

  it("journals a stopped ask as stopped", async () => {
    const abort = new AbortController();
    h.gate = Promise.resolve().then(() => abort.abort());
    await sharedAnalysis(job, { signal: abort.signal });
    expect(analysisLines().at(-1)!).toContain("outcome=stopped");
  });

  it("journals the tools of a finished run: one field per tool, the reason, truncated and keep", async () => {
    h.tools = [
      { name: "dependency-cruiser", version: "1", status: "complete" },
      { name: "jscpd", version: "1", status: "not_measured", reason: "analyzer-unavailable" },
    ];
    await sharedAnalysis(job);
    const line = journalTail(50).find((l) => l.includes(" analysis-tools:"))!;
    expect(line).toContain("dependency-cruiser=complete");
    expect(line).toContain("jscpd=not_measured(analyzer-unavailable)");
    expect(line).toMatch(/keep=\d+/);
  });
});

describe("sharedAnalysis progress", () => {
  // regression: a review that joined a run another asker started (the indexer's pass, a code action) got no progress, so its
  // `analyse` row sat at 0/1 for the whole run.
  it("regression: analyse progress reaches the review while the worker runs", async () => {
    let release!: () => void;
    h.gate = new Promise<void>((r) => { release = r; });
    const owner: Array<{ done: number; total: number }> = [];
    const joiner: Array<{ done: number; total: number }> = [];
    const first = sharedAnalysis(job, { onProgress: (p) => owner.push(p) });
    await tick();
    const second = sharedAnalysis(job, { onProgress: (p) => joiner.push(p) });
    await tick();
    (h.hooks as Hooks).onProgress!({ done: 2, total: 9 });
    (h.hooks as Hooks).onProgress!({ done: 5, total: 9 });
    release();
    await Promise.all([first, second]);
    expect(owner).toEqual([{ done: 2, total: 9 }, { done: 5, total: 9 }]);
    expect(joiner).toEqual([{ done: 2, total: 9 }, { done: 5, total: 9 }]);
  });

  it("a late joiner is told the latest progress at once", async () => {
    let release!: () => void;
    h.gate = new Promise<void>((r) => { release = r; });
    const first = sharedAnalysis(job);
    await tick();
    (h.hooks as Hooks).onProgress!({ done: 3, total: 9 });
    const seen: Array<{ done: number; total: number }> = [];
    const second = sharedAnalysis(job, { onProgress: (p) => seen.push(p) });
    await tick();
    release();
    await Promise.all([first, second]);
    expect(seen[0]).toEqual({ done: 3, total: 9 });
  });
});
