import { describe, expect, it, vi } from "vitest";

vi.mock("../contextPack/preSearchSource", () => ({
  whereDefinedOnce: vi.fn(async () => "defined in src/a.ts:1"),
  preSearchOnce: vi.fn(async () => "pre-search block"),
}));

const signal = new AbortController().signal;

describe("the editor's context executors come from the shared contextExecutors", () => {
  it("regression: every registered context row has a runner on the executors the editor builds", async () => {
    const { VSCODE_CONTEXT_EXECUTOR_IDS, VSCODE_PREFETCH_REGISTRY, editorPrefetchExecutors } = await import("./executors");
    const executors = editorPrefetchExecutors({ root: () => "/ws", tools: () => undefined });
    expect([...VSCODE_CONTEXT_EXECUTOR_IDS].sort()).toEqual(["context.pre-search", "symbols.where-defined"]);
    for (const id of VSCODE_CONTEXT_EXECUTOR_IDS) {
      expect(VSCODE_PREFETCH_REGISTRY.map((a) => a.id)).toContain(id);
      expect(executors[id]).toBeDefined();
    }
  });

  it("regression: the shared executor bodies run the editor's memoised computations", async () => {
    const { editorPrefetchExecutors } = await import("./executors");
    const executors = editorPrefetchExecutors({ root: () => "/ws", tools: () => undefined });
    expect(await executors["symbols.where-defined"]!.run("where is Widget defined", signal)).toEqual({ actionId: "symbols.where-defined", text: "defined in src/a.ts:1" });
    expect(await executors["context.pre-search"]!.run("how does Widget work", signal)).toEqual({ actionId: "context.pre-search", text: "pre-search block" });
  });
});
