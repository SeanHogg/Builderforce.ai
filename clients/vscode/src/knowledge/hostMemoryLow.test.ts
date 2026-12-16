import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...args: unknown[]) => m.replace(/\{(\d+)\}/g, (_x, i: string) => String(args[Number(i)])) },
}));

const { assertHostMemory, assertHostMemoryResampled, HostMemoryLow, memoryDeferralNote, refusalOf, withDeferralNote } = await import("./hostMemoryLow");
const { resetHostHeapBudget, setHostHeapBudget, useHostHeapReader } = await import("./hostHeapBudget");

const MB = 1048576;

afterEach(() => { resetHostHeapBudget(); });

describe("HostMemoryLow", () => {
  it("carries the code and the numbers, worded with the MB in use and allowed", () => {
    const error = new HostMemoryLow(1700 * MB, 1600 * MB);
    expect(error.code).toBe("host_memory_low");
    expect(error.usedBytes).toBe(1700 * MB);
    // regression: one byte format everywhere (2026-12-16)
    expect(error.message).toContain("1.7 GB in use of 1.6 GB allowed");
  });
});

describe("refusalOf", () => {
  it("is undefined for an admitted operation and the error for a refused one", () => {
    expect(refusalOf({ admitted: true })).toBeUndefined();
    expect(refusalOf({ admitted: false, code: "host_memory_low", usedBytes: 2 * MB, budgetBytes: MB })).toBeInstanceOf(HostMemoryLow);
  });
});

describe("assertHostMemory", () => {
  it("throws HostMemoryLow over the budget and returns under it", () => {
    useHostHeapReader(() => 300 * MB);
    setHostHeapBudget(200 * MB);
    expect(() => assertHostMemory("pack.load")).toThrow(HostMemoryLow);
    setHostHeapBudget(400 * MB);
    expect(() => assertHostMemory("pack.load")).not.toThrow();
  });

  it("the resampled form reads again before it throws: a heap that freed in between is admitted", async () => {
    const reads = [300 * MB, 100 * MB];
    useHostHeapReader(() => reads.shift() ?? 100 * MB);
    setHostHeapBudget(200 * MB);
    await expect(assertHostMemoryResampled("pack.load")).resolves.toBeUndefined();
  });

  it("the resampled form throws when the heap is still over after the wait", async () => {
    useHostHeapReader(() => 300 * MB);
    setHostHeapBudget(200 * MB);
    await expect(assertHostMemoryResampled("pack.load")).rejects.toBeInstanceOf(HostMemoryLow);
  });
});

describe("the deferral note of the index status", () => {
  const base = { rootId: "r", ready: 2 as const, working: null, pending: 0 };

  it("is added for a memory-deferred queue and a memory-waiting L3 pass, each with its own wording", () => {
    expect(withDeferralNote({ ...base, deferred: "memory" }).note).toBe(memoryDeferralNote("indexer"));
    expect(withDeferralNote({ ...base, l3Waiting: "memory" }).note).toBe(memoryDeferralNote("l3"));
    expect(memoryDeferralNote("indexer")).not.toBe(memoryDeferralNote("l3"));
  });

  it("leaves every other status untouched (the same object)", () => {
    const busy = { ...base, l3Waiting: "busy" as const };
    expect(withDeferralNote(busy)).toBe(busy);
    expect(withDeferralNote(base)).toBe(base);
  });
});
