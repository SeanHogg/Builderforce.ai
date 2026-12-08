import { afterEach, describe, expect, it } from "vitest";
import { admitHeavy, HOST_HEAP_BUDGET_BYTES, onHeapRefusal, REFUSAL_LOG_WINDOW_MS, resetHostHeapBudget, setHostHeapBudget, useHostHeapReader } from "./hostHeapBudget";
import { clearJournal, journalTail } from "./knowledgeJournal";

const MB = 1048576;

afterEach(() => { resetHostHeapBudget(); clearJournal(); });

describe("admitHeavy", () => {
  it("defaults to a budget of 1.6 GB", () => {
    expect(HOST_HEAP_BUDGET_BYTES).toBe(Math.round(1.6 * 1024 * MB));
    expect(admitHeavy("review.start", { readHeap: () => HOST_HEAP_BUDGET_BYTES })).toEqual({ admitted: true });
  });

  it("refuses with host_memory_low and the numbers once the heap is over the budget", () => {
    expect(admitHeavy("review.start", { readHeap: () => HOST_HEAP_BUDGET_BYTES + 1 })).toEqual({
      admitted: false, code: "host_memory_low", usedBytes: HOST_HEAP_BUDGET_BYTES + 1, budgetBytes: HOST_HEAP_BUDGET_BYTES,
    });
  });

  it("reads the injected heap reader and the replaced budget when no per-call deps are given", () => {
    useHostHeapReader(() => 300 * MB);
    expect(admitHeavy("view.load")).toEqual({ admitted: true });
    setHostHeapBudget(200 * MB);
    expect(admitHeavy("view.load")).toEqual({ admitted: false, code: "host_memory_low", usedBytes: 300 * MB, budgetBytes: 200 * MB });
    setHostHeapBudget(undefined);
    expect(admitHeavy("view.load")).toEqual({ admitted: true });
  });

  it("journals a refusal once per operation per window (a background poll asks every few hundred ms)", () => {
    let now = 1_000;
    const deps = { readHeap: () => 2 * HOST_HEAP_BUDGET_BYTES, now: () => now };
    admitHeavy("indexer.pass", deps);
    admitHeavy("indexer.pass", deps);
    admitHeavy("l3.pass", deps);
    expect(journalTail(10).filter((l) => l.includes("heap-admission"))).toHaveLength(2);
    now += REFUSAL_LOG_WINDOW_MS;
    admitHeavy("indexer.pass", deps);
    expect(journalTail(10).filter((l) => l.includes("heap-admission"))).toHaveLength(3);
  });

  it("regression: a refusal notifies the refusal listener once per window", () => {
    let now = 1_000;
    const deps = { readHeap: () => 2 * HOST_HEAP_BUDGET_BYTES, now: () => now };
    const seen: unknown[] = [];
    const stop = onHeapRefusal((r) => seen.push(r));
    admitHeavy("indexer.pass", deps);
    admitHeavy("indexer.pass", deps);
    expect(seen).toEqual([{ op: "indexer.pass", usedBytes: 2 * HOST_HEAP_BUDGET_BYTES, budgetBytes: HOST_HEAP_BUDGET_BYTES, at: 1_000 }]);
    now += REFUSAL_LOG_WINDOW_MS;
    admitHeavy("indexer.pass", deps);
    expect(seen).toHaveLength(2);
    stop();
    now += REFUSAL_LOG_WINDOW_MS;
    admitHeavy("indexer.pass", deps);
    expect(seen).toHaveLength(2);
  });

  it("regression: a throwing refusal listener does not change the admission result and is journaled", () => {
    onHeapRefusal(() => { throw new Error("listener boom"); });
    const result = admitHeavy("review.start", { readHeap: () => HOST_HEAP_BUDGET_BYTES + 1 });
    expect(result).toEqual({ admitted: false, code: "host_memory_low", usedBytes: HOST_HEAP_BUDGET_BYTES + 1, budgetBytes: HOST_HEAP_BUDGET_BYTES });
    expect(journalTail(10).some((l) => l.includes("heap-admission-listener-error") && l.includes("listener boom"))).toBe(true);
  });

  it("resetHostHeapBudget drops the refusal listeners", () => {
    const seen: unknown[] = [];
    onHeapRefusal((r) => seen.push(r));
    resetHostHeapBudget();
    admitHeavy("review.start", { readHeap: () => 2 * HOST_HEAP_BUDGET_BYTES });
    expect(seen).toEqual([]);
  });

  it("journals nothing for an admitted operation", () => {
    admitHeavy("review.start", { readHeap: () => 1 });
    expect(journalTail(10)).toEqual([]);
  });
});
