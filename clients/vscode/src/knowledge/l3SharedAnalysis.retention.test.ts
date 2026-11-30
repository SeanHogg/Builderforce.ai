import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  key: "abcdef0123456789|r|.|.|-|g" as string | null,
  keyOf: undefined as ((job: { rootId: string; path?: string }) => string) | undefined,
  tools: [{ name: "knip", version: "1", status: "complete" }] as Array<Record<string, unknown>>,
  runs: 0,
}));
vi.mock("../tools/localCapabilities", () => ({ buildLocalCapabilityProvider: () => ({}) }));
vi.mock("@builderforce/code/graph", () => ({ repoMapPort: {} }));
vi.mock("./l3Worker", () => ({
  runL3InWorker: vi.fn(async () => { h.runs += 1; return { extracted: [], snapshot: { tools: h.tools }, edges: 1 }; }),
}));
vi.mock("@builderforce/agent-tools/knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@builderforce/agent-tools/knowledge")>()),
  workspaceAnalysisKey: async (deps: { rootId: string; path?: string }) => (h.keyOf ? h.keyOf(deps) : h.key),
}));

import { forgetSharedAnalyses, holdFreshAnalysis, sharedAnalysis } from "./l3SharedAnalysis";

const job = { folderPath: "/ws", rootId: "r" };
const MINUTE = 60_000;

beforeEach(() => {
  forgetSharedAnalyses();
  h.key = "abcdef0123456789|r|.|.|-|g"; h.keyOf = undefined; h.runs = 0;
  h.tools = [{ name: "knip", version: "1", status: "complete" }];
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => { vi.useRealTimers(); });

describe("sharedAnalysis keeps a partial analysis of an unchanged tree", () => {
  it("regression: a partial analysis of an unchanged tree is served from the cache on the next review", async () => {
    h.tools = [{ name: "jscpd", version: "1", status: "failed", error: "2 imports could not be resolved" }];
    await sharedAnalysis(job);
    vi.setSystemTime(Date.now() + 10 * MINUTE); // well past the short retain
    await sharedAnalysis(job);
    expect(h.runs).toBe(1);
  });

  it("regression: a timed-out tool is still retried after the short retain", async () => {
    h.tools = [{ name: "knip", version: "1", status: "failed", error: "command timed out after 180000ms" }];
    await sharedAnalysis(job);
    vi.setSystemTime(Date.now() + 1 * MINUTE);
    await sharedAnalysis(job);
    expect(h.runs).toBe(1); // still inside the short retain
    vi.setSystemTime(Date.now() + 3 * MINUTE);
    await sharedAnalysis(job);
    expect(h.runs).toBe(2);
  });

  it("regression: a fresh ask re-runs a kept partial analysis", async () => {
    h.tools = [{ name: "jscpd", version: "1", status: "failed", error: "No JSON report in analyzer output" }];
    await sharedAnalysis(job);
    await sharedAnalysis(job);
    expect(h.runs).toBe(1);
    const release = holdFreshAnalysis("r");
    await sharedAnalysis(job);
    release();
    expect(h.runs).toBe(2);
  });
});

describe("sharedAnalysis holds analyses per root", () => {
  const scoped = (deps: { rootId: string; path?: string }): string => `sha1|${deps.rootId}|.|${deps.path ?? "."}|-|g`;

  it("regression: analyses of one root do not evict another root's", async () => {
    h.keyOf = scoped;
    await sharedAnalysis({ folderPath: "/b", rootId: "b" });
    for (const path of ["p1", "p2", "p3"]) await sharedAnalysis({ folderPath: "/a", rootId: "a", path });
    expect(h.runs).toBe(4);
    await sharedAnalysis({ folderPath: "/b", rootId: "b" });
    expect(h.runs).toBe(4);
  });

  it("one root keeps its two most recently used scopes", async () => {
    h.keyOf = scoped;
    const ask = (path: string) => sharedAnalysis({ folderPath: "/a", rootId: "a", path });
    await ask("p1"); await ask("p2");
    await ask("p1"); // p1 is now more recent than p2
    await ask("p3"); // evicts p2
    expect(h.runs).toBe(3);
    await ask("p1");
    expect(h.runs).toBe(3);
    await ask("p2");
    expect(h.runs).toBe(4);
  });
});
