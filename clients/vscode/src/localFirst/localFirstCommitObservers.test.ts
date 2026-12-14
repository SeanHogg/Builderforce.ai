import { expect, it, vi } from "vitest";
import { createCommitObservers } from "./localFirstCommitObservers";

it("regression: observers see the whole batch only after durability, and never see a rolled-back transaction", async () => {
  const report = vi.fn();
  const observers = createCommitObservers(report);
  const received = vi.fn();
  observers.subscribe(() => { throw new Error("observer"); });
  const unsubscribe = observers.subscribe(received);
  const change = { records: new Map(), events: true, syncState: false };
  await expect(observers.duringBatch(async () => {
    observers.changed(change);
    throw new Error("fsync failed");
  })).rejects.toThrow("fsync failed");
  expect(received).not.toHaveBeenCalled();
  await observers.duringBatch(async () => {
    observers.changed(change);
    expect(received).not.toHaveBeenCalled();
  });
  expect(received).toHaveBeenCalledExactlyOnceWith(change);
  expect(report).toHaveBeenCalledTimes(1);
  unsubscribe();
  observers.changed();
  expect(received).toHaveBeenCalledTimes(1);
});
