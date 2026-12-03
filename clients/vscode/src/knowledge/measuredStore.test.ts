import { describe, expect, it, vi } from "vitest";
import type { KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";
import type { HeapCost } from "../diagnostics/heapCost";
import { measuredStore } from "./measuredStore";

/** A store with real state behind private members, so a wrapper that loses `this` would show. */
class FakeStore {
  #facts = [{ key: "f1" }];
  scopes = vi.fn(async () => [{ rootId: "r" }]);
  async facts(_scope: unknown) { return this.#facts; }
  async relations(_scope: unknown) { return [{ key: "r1" }]; }
  getExtracted = vi.fn(async () => undefined);
}

describe("measuredStore", () => {
  it("measures the full reads (facts, relations) under replicatedStore.<name> and returns their rows", async () => {
    const costs: HeapCost[] = [];
    const store = measuredStore(new FakeStore() as unknown as KnowledgeStore, { record: (c) => costs.push(c) });
    expect(await store.facts({ rootId: "r" } as never)).toEqual([{ key: "f1" }]);
    expect(await store.relations({ rootId: "r" } as never)).toEqual([{ key: "r1" }]);
    expect(costs.map((c) => c.op)).toEqual(["replicatedStore.facts", "replicatedStore.relations"]);
  });

  it("passes every other member through untouched and unmeasured", async () => {
    const costs: HeapCost[] = [];
    const inner = new FakeStore();
    const store = measuredStore(inner as unknown as KnowledgeStore, { record: (c) => costs.push(c) });
    expect(await store.scopes()).toEqual([{ rootId: "r" }]);
    await store.getExtracted?.("h");
    expect(inner.scopes).toHaveBeenCalledTimes(1);
    expect(inner.getExtracted).toHaveBeenCalledWith("h");
    expect(costs).toEqual([]);
  });

  it("a failing read still records its cost and rethrows", async () => {
    const costs: HeapCost[] = [];
    const inner = { facts: async () => { throw new Error("pull failed"); } } as unknown as KnowledgeStore;
    await expect(measuredStore(inner, { record: (c) => costs.push(c) }).facts({} as never)).rejects.toThrow("pull failed");
    expect(costs).toHaveLength(1);
  });
});
