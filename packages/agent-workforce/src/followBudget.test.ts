import { describe, expect, it, vi } from "vitest";
import { followManifestBudget } from "./followBudget.js";

/** A manifest the workforce reader accepts, carrying only a budget. */
const manifest = (budget?: { usdPerDay?: number; usdPerMonth?: number }) =>
  ({ name: "org", agents: { a: { role: "writer" } }, capabilities: { workforce: { ...(budget ? { budget } : {}) } } }) as unknown;

describe("followManifestBudget", () => {
  it("applies a changed budget", () => {
    const setBudget = vi.fn();
    const follow = followManifestBudget({ setBudget }, {}, () => undefined);
    follow(manifest({ usdPerDay: 5 }));
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 5 });
  });

  it("does nothing when the budget is the one the workforce was built with, or the one last applied", () => {
    const setBudget = vi.fn();
    const follow = followManifestBudget({ setBudget }, { usdPerDay: 5 }, () => undefined);
    follow(manifest({ usdPerDay: 5 }));
    follow(manifest({ usdPerDay: 8 }));
    follow(manifest({ usdPerDay: 8 }));
    expect(setBudget).toHaveBeenCalledTimes(1);
  });

  it("treats a removed budget as a change that lifts the caps", () => {
    const setBudget = vi.fn();
    const follow = followManifestBudget({ setBudget }, { usdPerDay: 5, usdPerMonth: 50 }, () => undefined);
    follow(manifest());
    expect(setBudget).toHaveBeenCalledWith({});
  });

  it("regression: a setBudget that throws is reported, never thrown, and leaves the baseline so the next edit retries", () => {
    const setBudget = vi.fn().mockImplementationOnce(() => {
      throw new Error("ledger busy");
    });
    const onError = vi.fn();
    const follow = followManifestBudget({ setBudget }, {}, onError);
    expect(() => follow(manifest({ usdPerDay: 3 }))).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(1);
    follow(manifest({ usdPerDay: 3 }));
    expect(setBudget).toHaveBeenCalledTimes(2);
  });

  it("an edit followed by a revert applies both, each against the last applied budget", () => {
    const setBudget = vi.fn();
    const follow = followManifestBudget({ setBudget }, { usdPerDay: 5 }, () => undefined);
    follow(manifest({ usdPerDay: 9 }));
    follow(manifest({ usdPerDay: 5 }));
    expect(setBudget).toHaveBeenCalledTimes(2);
    expect(setBudget.mock.calls[1]![0]).toMatchObject({ usdPerDay: 5 });
  });
});
