import { describe, expect, it, vi } from "vitest";
import type { HeapCost } from "./heapCost";
import { hostHeapLine } from "./hostHeapLine";

const MB = 1048576;
const stats = () => ({ used_heap_size: 100 * MB, heap_size_limit: 4000 * MB });
const cost = (op: string, delta: number): HeapCost => ({ op, heapUsed: 200 * MB, delta, lagMax: 3, ms: 1 });

describe("hostHeapLine", () => {
  it("asks for the snapshot in the extension's heap folder and in Node's own", async () => {
    const newest = vi.fn(async (_folders: readonly string[]) => undefined);
    await hostHeapLine("/storage", { stats, largest: () => [], newest });
    const folders = newest.mock.calls[0]![0];
    expect(folders[0]).toMatch(/storage[\\/]heap$/);
    expect(folders.length).toBeGreaterThanOrEqual(1);
  });

  it("a snapshot lookup that throws never fails the line: it reads `snapshot=none`", async () => {
    const line = await hostHeapLine("/storage", { stats, largest: () => [], newest: async () => { throw new Error("EACCES"); } });
    expect(line).toContain("snapshot=none");
  });

  it("lists the largest costs in the order given, joined with `; `", async () => {
    const line = await hostHeapLine("/storage", { stats, largest: () => [cost("a", 5 * MB), cost("b", 1 * MB)], newest: async () => undefined });
    expect(line).toContain("largest: a heapUsed=200.0MB delta=+5.0MB lagMax=3ms; b heapUsed=200.0MB delta=+1.0MB lagMax=3ms");
  });

  it("without injected deps it reads the live V8 statistics and the session's record", async () => {
    const line = await hostHeapLine("/nonexistent-storage-dir");
    expect(line).toMatch(/^heap used=[\d.]+MB limit=[\d.]+MB · largest: .+ · snapshot=/);
  });
});
