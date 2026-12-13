/**
 * PERF BUDGET (deterministic): plan ADMISSION. 2026-12-13: a plan walked ~64,300 files, took the host heap to ~1.9 GB and VS Code
 * died with 0xE0000008 three times, and each restart walked the same files straight back into the crash. The heap gate refuses a plan
 * BEFORE any file is read, and the in-flight sentinel makes the restart after a crash skip the automatic plan once. Nothing is timed.
 */

import { describe, expect, it, vi } from "vitest";
import { perfBaselineForTests } from "../diagnostics/perfBaseline.test-util";
import { admitHeavyResampled, HOST_HEAP_BUDGET_BYTES, type Admission } from "./hostHeapBudget";
import { guardedPlan, PlanInterrupted, type PlanGuardDeps, type PlanSentinelStore } from "./planGuard";

const MB = 1048576;
const budgets = perfBaselineForTests().budgets;

const memorySentinel = (initial = ""): PlanSentinelStore & { writes: string[] } => {
  let value = initial;
  const writes: string[] = [];
  return { writes, get: () => value || undefined, set: (next) => { value = next; writes.push(next); } };
};

/** The production admit (`assertHostMemoryResampled`) over the real gate, with the heap reading injected. */
const admitWith = (usedMB: number, budgetMB: number) => async (op: string): Promise<void> => {
  const admission: Admission = await admitHeavyResampled(op, { readHeap: () => usedMB * MB, budgetBytes: budgetMB * MB, postGc: () => undefined, wait: async () => undefined });
  if (!admission.admitted) throw Object.assign(new Error("host_memory_low"), { code: admission.code });
};

const depsOf = (over: Partial<PlanGuardDeps> & { sentinel: PlanSentinelStore }): PlanGuardDeps => ({ admit: async () => undefined, log: vi.fn(), ...over });

describe("regression: a plan over the heap budget is refused before anything is walked", () => {
  it("the production gate stays below the heap the host died at", () => {
    expect(HOST_HEAP_BUDGET_BYTES / MB).toBeLessThanOrEqual(budgets.planHeapAdmitMB.max);
  });

  it("refuses a plan when the heap is over the gate: the walk never runs and no sentinel is written", async () => {
    const sentinel = memorySentinel();
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel, admit: admitWith(1900, budgets.planHeapAdmitMB.max) }), "review.plan", false, walk)).rejects.toMatchObject({ code: "host_memory_low" });
    expect(walk).not.toHaveBeenCalled();
    expect(sentinel.writes).toEqual([]);
  });

  it("refuses an automatic plan too: the gate is for every caller", async () => {
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel: memorySentinel(), admit: admitWith(1900, 1600) }), "index.reconcile", true, walk)).rejects.toMatchObject({ code: "host_memory_low" });
    expect(walk).not.toHaveBeenCalled();
  });

  it("admits a plan under the gate and walks it once", async () => {
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel: memorySentinel(), admit: admitWith(300, 1600) }), "review.plan", false, walk)).resolves.toBe("walked");
    expect(walk).toHaveBeenCalledTimes(1);
  });
});

describe("regression: the in-flight sentinel stops a crashed walk from being walked straight back", () => {
  it("is set while the walk runs and cleared when it settles, even when the walk throws", async () => {
    const sentinel = memorySentinel();
    let during: string | undefined;
    await expect(guardedPlan(depsOf({ sentinel, pid: 7, now: () => 99 }), "review.plan", false, async () => {
      during = sentinel.get();
      throw new Error("walk failed");
    })).rejects.toThrow("walk failed");
    expect(during).toBe("7:99:review.plan");
    expect(sentinel.get()).toBeUndefined();
  });

  it("skips the next AUTOMATIC plan once when the previous walk's host is dead, without walking", async () => {
    const sentinel = memorySentinel("4242:1:review.plan");
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel, pid: 7, isAlive: () => false }), "index.reconcile", true, walk)).rejects.toBeInstanceOf(PlanInterrupted);
    expect(walk).not.toHaveBeenCalled();
    // The mark is cleared by that skip, so the plan after it runs.
    await expect(guardedPlan(depsOf({ sentinel, pid: 7, isAlive: () => false }), "index.reconcile", true, walk)).resolves.toBe("walked");
  });

  it("a person's own plan after a crash still runs, and a mark of another LIVE process is not an interruption", async () => {
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel: memorySentinel("4242:1:x"), pid: 7, isAlive: () => false }), "review.plan", false, walk)).resolves.toBe("walked");
    await expect(guardedPlan(depsOf({ sentinel: memorySentinel("4242:1:x"), pid: 7, isAlive: () => true }), "index.reconcile", true, walk)).resolves.toBe("walked");
  });

  it("a mark written by this very process (a concurrent plan) is not an interruption either", async () => {
    const walk = vi.fn(async () => "walked");
    await expect(guardedPlan(depsOf({ sentinel: memorySentinel("7:1:review.plan"), pid: 7, isAlive: () => false }), "index.reconcile", true, walk)).resolves.toBe("walked");
  });
});
