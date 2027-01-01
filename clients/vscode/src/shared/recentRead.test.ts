import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recentRead } from "./recentRead";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("shares one read between callers, until it is old", async () => {
  const read = vi.fn(async () => "a");
  const recent = recentRead(read, 1_000);
  await expect(Promise.all([recent.get(), recent.get()])).resolves.toEqual(["a", "a"]);
  expect(read).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(1_000);
  await recent.get();
  expect(read).toHaveBeenCalledTimes(2);
});

it("regression: an answer dropped while it was being read is never handed out", async () => {
  const answers: ((value: string) => void)[] = [];
  const recent = recentRead(() => new Promise<string>((resolve) => { answers.push(resolve); }), 1_000);
  const old = recent.get();
  recent.drop();
  const next = recent.get();
  answers[1]!("new account");
  answers[0]!("old account");
  await expect(old).resolves.toBeUndefined();
  await expect(next).resolves.toBe("new account");
});

it("does not keep a read that failed", async () => {
  const read = vi.fn(async () => "a").mockRejectedValueOnce(new Error("offline"));
  const recent = recentRead(read, 1_000);
  await expect(recent.get()).rejects.toThrow("offline");
  await expect(recent.get()).resolves.toBe("a");
});
