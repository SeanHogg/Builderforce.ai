/**
 * The kernel's USD cap against a ledger SHARED with other runs: before every turn the cap is read live from the meter, and the
 * turn is reserved on the ledger (`SpendMeter.reserve`) - a run is contained when the ledger cannot cover it, whatever its own
 * meter says. A run released at its end gives its hold back. A meter with no shared ledger behaves exactly as before.
 */
import { describe, expect, it } from "vitest";
import { runBudgetBlocker } from "@builderforce/agent-tools/run-guards";
import { localSpendMeter, usdBudget, type SpendMeter, type SpendReservation } from "../../src/index.js";

const ONE_USD_MC = 100_000;

/** A meter over a shared pool of millicents: `reserve` holds `turnMc` of it, one step, and `release` gives it back. */
function sharedMeter(pool: { leftMc: number; heldMc: number }, turnMc: number): SpendMeter & { reserved: number } {
  let own = 0;
  let held = 0;
  const meter = {
    reserved: 0,
    spentMc: () => own,
    unpricedCalls: () => 0,
    capMc: () => own + pool.leftMc,
    add: (pricedMc: number | undefined) => {
      own += pricedMc ?? 0;
    },
    reserve: (): SpendReservation => {
      pool.heldMc -= held;
      held = 0;
      const available = pool.leftMc - pool.heldMc;
      if (available < turnMc) return { ok: false, remainingMc: available, neededMc: turnMc };
      held = turnMc;
      pool.heldMc += turnMc;
      meter.reserved += 1;
      return { ok: true };
    },
    release: () => {
      pool.heldMc -= held;
      held = 0;
    },
  };
  return meter;
}

describe("the kernel USD cap on a shared ledger", () => {
  it("regression: beforeTurn refuses a turn when the shared remainder is below what the turn is expected to need", () => {
    const pool = { leftMc: 500, heldMc: 0 };
    const budget = usdBudget(1, sharedMeter(pool, 1_000))!;
    const verdict = budget.beforeTurn();
    expect(verdict).toMatchObject({ kind: "contain", blocker: { kind: "budget_exhausted" } });
    expect(verdict && verdict.kind === "contain" ? verdict.text : "").toContain("shared spend budget");
    expect(verdict && verdict.kind === "contain" ? verdict.blocker : undefined).toEqual(runBudgetBlocker("spend", 1_000, 500));
  });

  it("regression: two runs on one ledger cannot both pass for the one turn the ledger can pay for", () => {
    const pool = { leftMc: 1_000, heldMc: 0 };
    const first = usdBudget(1, sharedMeter(pool, 1_000))!;
    const second = usdBudget(1, sharedMeter(pool, 1_000))!;
    expect(first.beforeTurn()).toBeUndefined();
    expect(second.beforeTurn()).toMatchObject({ kind: "contain" });
  });

  it("holds the turn on the ledger when it passes, and release gives the hold back for the next run", () => {
    const pool = { leftMc: 1_000, heldMc: 0 };
    const first = usdBudget(1, sharedMeter(pool, 1_000))!;
    const second = usdBudget(1, sharedMeter(pool, 1_000))!;
    expect(first.beforeTurn()).toBeUndefined();
    expect(pool.heldMc).toBe(1_000);
    first.release();
    expect(pool.heldMc).toBe(0);
    expect(second.beforeTurn()).toBeUndefined();
  });

  it("regression: the cap is read live before every turn, not once when the budget is made", () => {
    const pool = { leftMc: ONE_USD_MC, heldMc: 0 };
    const meter = sharedMeter(pool, 1);
    const budget = usdBudget(1, meter)!;
    expect(budget.beforeTurn()).toBeUndefined();
    pool.leftMc = 0; // another run spent what was left
    expect(budget.beforeTurn()).toMatchObject({ kind: "contain", capMc: 0 });
  });

  it("a meter with no shared ledger is held to its own cap alone, as before", () => {
    const meter = localSpendMeter();
    const budget = usdBudget(1, meter)!;
    meter.add(ONE_USD_MC / 2);
    expect(budget.beforeTurn()).toBeUndefined();
    expect(() => budget.release()).not.toThrow();
    meter.add(ONE_USD_MC / 2);
    expect(budget.beforeTurn()).toMatchObject({ kind: "contain" });
  });
});
