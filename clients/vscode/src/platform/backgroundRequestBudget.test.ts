import { expect, it, vi } from "vitest";
import { createBackgroundRequestBudget } from "./backgroundRequestBudget";

it("reserves no budget while denied and shares one slot across racing background triggers", async () => {
  let now = 0;
  let allowed = false;
  let complete!: () => void;
  const interval = 300_000;
  const budget = createBackgroundRequestBudget(() => now);
  const work = vi.fn(() => new Promise<void>((resolve) => { complete = resolve; }));
  const run = () => budget.run(() => allowed, interval, work);

  expect(await run()).toBe(false);
  expect(work).not.toHaveBeenCalled();
  allowed = true;
  const first = run();
  now += interval * 2;
  expect(await run()).toBe(false);
  complete();
  expect(await first).toBe(true);

  const second = run();
  complete();
  expect(await second).toBe(true);
  expect(await run()).toBe(false);
  expect(work).toHaveBeenCalledTimes(2);
});

it("counts a failed request against the minimum gap and allows recovery when the slot expires", async () => {
  let now = 0;
  const budget = createBackgroundRequestBudget(() => now);
  const request = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const run = () => budget.run(() => true, 30_000, request);
  await expect(run()).rejects.toThrow("offline");
  expect(await run()).toBe(false);
  now = 30_000;
  expect(await run()).toBe(true);
});
