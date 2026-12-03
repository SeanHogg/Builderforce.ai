import { afterEach, describe, expect, it, vi } from "vitest";
import { createPromotionGuard, promotionRetryDelay, type PromotionGuardPorts } from "./localFirstPromotionGuard";

afterEach(() => {
  vi.useRealTimers();
});

function ports(over: Partial<PromotionGuardPorts> = {}) {
  const calls = { compactNow: 0, compactAfterOpen: 0, retry: 0 };
  const reported: unknown[] = [];
  const storage = {
    hasPending: vi.fn(() => true),
    hasPendingRows: vi.fn(() => true),
    promote: vi.fn(async () => 5),
    promoteLocked: vi.fn(async () => 5),
  };
  const full: PromotionGuardPorts = {
    storage, enabled: true, isOpen: () => true,
    compactNow: () => { calls.compactNow += 1; },
    compactAfterOpen: () => { calls.compactAfterOpen += 1; },
    retry: async () => { calls.retry += 1; },
    report: (error) => { reported.push(error); },
    retryDelayMs: () => 10,
    ...over,
  };
  return { full, storage, calls, reported };
}

describe("promotionRetryDelay", () => {
  it("starts at 5 s, doubles, and is capped at 15 minutes", () => {
    expect([1, 2, 3].map(promotionRetryDelay)).toEqual([5_000, 10_000, 20_000]);
    expect(promotionRetryDelay(40)).toBe(15 * 60_000);
  });
});

describe("the promotion guard", () => {
  it("regression: a failed promotion is REPORTED, not thrown, and is retried after the delay", async () => {
    vi.useFakeTimers();
    const { full, storage, calls, reported } = ports();
    storage.promote.mockRejectedValueOnce(new Error("disk full"));
    const guard = createPromotionGuard(full);
    await expect(guard.promoteOnOpen()).resolves.toBeUndefined();
    expect(reported).toHaveLength(1);
    expect(String(reported[0])).toContain("disk full");
    expect(calls.retry).toBe(0);
    await vi.advanceTimersByTimeAsync(10);
    expect(calls.retry).toBe(1);
  });

  it("regression: a failure under a commit's lock is reported too, and one retry is pending at a time", async () => {
    vi.useFakeTimers();
    const { full, storage, calls, reported } = ports();
    storage.promoteLocked.mockRejectedValue(new Error("busy"));
    const guard = createPromotionGuard(full);
    await guard.promoteAfterRefresh();
    await guard.promoteAfterRefresh();
    expect(reported).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(calls.retry).toBe(1);
  });

  it("a promotion that moved rows folds main: now once open, after the open otherwise", async () => {
    const open = ports();
    await createPromotionGuard(open.full).promoteAfterRefresh();
    expect(open.calls).toMatchObject({ compactNow: 1, compactAfterOpen: 0 });
    const opening = ports({ isOpen: () => false });
    await createPromotionGuard(opening.full).promoteOnOpen();
    expect(opening.calls).toMatchObject({ compactNow: 0, compactAfterOpen: 1 });
  });

  it("regression: disabled, it moves nothing (open or commit) but still blocks compaction while rows wait in main", async () => {
    const { full, storage } = ports({ enabled: false });
    const guard = createPromotionGuard(full);
    await guard.promoteOnOpen();
    await guard.promoteAfterRefresh();
    expect(storage.promote).not.toHaveBeenCalled();
    expect(storage.promoteLocked).not.toHaveBeenCalled();
    expect(guard.blocked()).toBe(true);
    storage.hasPendingRows.mockReturnValue(false);
    expect(guard.blocked()).toBe(false);
  });

  it("enabled, a commit with nothing pending does not touch the lock-held promotion", async () => {
    const { full, storage } = ports();
    storage.hasPending.mockReturnValue(false);
    await createPromotionGuard(full).promoteAfterRefresh();
    expect(storage.promoteLocked).not.toHaveBeenCalled();
  });

  it("regression: a refused compaction is reported once per pending spell", () => {
    const { full, storage, reported } = ports();
    const guard = createPromotionGuard(full);
    guard.onBlocked();
    guard.onBlocked();
    expect(reported).toHaveLength(1);
    storage.hasPendingRows.mockReturnValue(false);
    guard.blocked(); // the spell ended
    storage.hasPendingRows.mockReturnValue(true);
    guard.onBlocked();
    expect(reported).toHaveLength(2);
  });
});
