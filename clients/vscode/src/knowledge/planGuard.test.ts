import { describe, expect, it, vi } from "vitest";
import { guardedPlan, PlanInterrupted, type PlanGuardDeps } from "./planGuard";

function deps(initial = "", over: Partial<PlanGuardDeps> = {}): { deps: PlanGuardDeps; value: () => string; log: string[]; admit: ReturnType<typeof vi.fn> } {
  let value = initial;
  const log: string[] = [];
  const admit = vi.fn(async () => undefined);
  return {
    value: () => value, log, admit,
    deps: { sentinel: { get: () => value || undefined, set: (v) => { value = v; } }, admit, log: (m) => log.push(m), pid: 100, isAlive: () => false, now: () => 5, ...over },
  };
}

describe("guardedPlan", () => {
  it("writes the sentinel before the walk and clears it after, even when the walk fails", async () => {
    const d = deps();
    let during = "";
    await guardedPlan(d.deps, "background.plan", true, async () => { during = d.value(); return 1; });
    expect(during).toBe("100:5:background.plan");
    expect(d.value()).toBe("");
    await expect(guardedPlan(d.deps, "background.plan", true, async () => { throw new Error("x"); })).rejects.toThrow("x");
    expect(d.value()).toBe("");
  });

  it("regression: after a host that died mid-plan, the next automatic plan is skipped once, logged, then plans", async () => {
    const d = deps("999:1:background.plan");
    const walk = vi.fn(async () => "ok");
    await expect(guardedPlan(d.deps, "background.plan", true, walk)).rejects.toBeInstanceOf(PlanInterrupted);
    expect(walk).not.toHaveBeenCalled();
    expect(d.log.join("\n")).toContain("previous host died during a plan");
    await expect(guardedPlan(d.deps, "background.plan", true, walk)).resolves.toBe("ok");
  });

  it("a plan the person asked for is never skipped by an interrupted mark", async () => {
    const d = deps("999:1:background.plan");
    await expect(guardedPlan(d.deps, "review.plan", false, async () => "ok")).resolves.toBe("ok");
  });

  it("a mark owned by another live process is not an interruption", async () => {
    const d = deps("999:1:background.plan", { isAlive: () => true });
    await expect(guardedPlan(d.deps, "background.plan", true, async () => "ok")).resolves.toBe("ok");
  });

  it("regression: a heap-admission refusal stops the plan before the sentinel is written or anything is walked", async () => {
    const refusal = new Error("host_memory_low");
    const d = deps("", { admit: async () => { throw refusal; } });
    const walk = vi.fn(async () => "ok");
    for (const [op, automatic] of [["background.plan", true], ["review.plan", false]] as const) {
      await expect(guardedPlan(d.deps, op, automatic, walk)).rejects.toBe(refusal);
    }
    expect(walk).not.toHaveBeenCalled();
    expect(d.value()).toBe("");
  });
});
