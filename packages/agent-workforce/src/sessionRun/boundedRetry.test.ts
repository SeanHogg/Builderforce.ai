import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlatformCallError } from "../fetchJson.js";
import { answerWithin, retryWithin, RETRY_WAITS_MS } from "./boundedRetry.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("regression: one failed request is tried again, and the answer is the later one's", async () => {
  const attempt = vi.fn(async (failedBefore: number) => {
    if (failedBefore === 0) throw new PlatformCallError("down", 503, null);
    return "stored";
  });
  const answer = retryWithin(attempt, 60_000);
  await vi.advanceTimersByTimeAsync(RETRY_WAITS_MS[0]);
  expect(await answer).toBe("stored");
  expect(attempt).toHaveBeenCalledTimes(2);
});

it("regression: it never tries for good: past its time it rejects with the last failure", async () => {
  const attempt = vi.fn(async () => { throw new Error("offline"); });
  const over = expect(retryWithin(attempt, 60_000)).rejects.toThrow("offline");
  await vi.advanceTimersByTimeAsync(60_000);
  await over;
  const tries = attempt.mock.calls.length;
  expect(tries).toBeGreaterThan(3);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(attempt).toHaveBeenCalledTimes(tries);
});

it("a refusal that will not change is not asked again", async () => {
  const attempt = vi.fn(async () => { throw new PlatformCallError("not yours", 403, null); });
  await expect(retryWithin(attempt, 60_000)).rejects.toThrow("not yours");
  expect(attempt).toHaveBeenCalledOnce();
});

it("regression: a call that hangs is given up, and its request with it", async () => {
  let given: AbortSignal | undefined;
  const hung = expect(answerWithin((signal) => { given = signal; return new Promise(() => undefined); }, 30_000, "The model gateway")).rejects.toThrow("The model gateway did not answer within 30 s.");
  await vi.advanceTimersByTimeAsync(29_999);
  expect(given!.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await hung;
  expect(given!.aborted).toBe(true);
  expect(await answerWithin(async () => 1, 30_000, "It")).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});

it("whoever asked can give the call up sooner, before it begins too", async () => {
  const stop = new AbortController();
  const follows = (signal: AbortSignal) => new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(new Error("aborted"));
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
  const stopped = expect(answerWithin(follows, 30_000, "It", stop.signal)).rejects.toThrow("aborted");
  stop.abort();
  await stopped;
  await expect(answerWithin(follows, 30_000, "It", stop.signal)).rejects.toThrow("aborted");
});
