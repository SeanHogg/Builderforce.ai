/** Asking the API again while it may still answer, for a bounded time: what a run ended with must not be lost to one failed request. */
import { isFinalRefusal } from "../fetchJson.js";

/** Waits between tries; the last one repeats until the time is up. */
export const RETRY_WAITS_MS = [1_000, 2_000, 5_000, 10_000, 20_000] as const;

/** `work`'s answer, or a rejection after `ms`. Its signal then gives the request up, and so does `stop`, at once. */
export async function answerWithin<T>(work: (signal: AbortSignal) => Promise<T>, ms: number, what: string, stop?: AbortSignal): Promise<T> {
  const given = new AbortController();
  const giveUp = () => given.abort();
  if (stop?.aborted) giveUp();
  stop?.addEventListener("abort", giveUp, { once: true });
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${what} did not answer within ${Math.round(ms / 1_000)} s.`));
      giveUp();
    }, ms);
  });
  return Promise.race([(async () => work(given.signal))(), late]).finally(() => {
    clearTimeout(timer);
    stop?.removeEventListener("abort", giveUp);
  });
}

/**
 * Try `attempt` until it answers. Rejects with the last failure once the next try would start later than `withinMs` from now,
 * or at once when the API's refusal will not change. `attempt` hears how many tries failed before it.
 */
export async function retryWithin<T>(attempt: (failedBefore: number) => Promise<T>, withinMs: number): Promise<T> {
  const deadline = Date.now() + withinMs;
  for (let failed = 0; ; failed += 1) {
    try {
      return await attempt(failed);
    } catch (error) {
      const wait = RETRY_WAITS_MS[Math.min(failed, RETRY_WAITS_MS.length - 1)]!;
      if (isFinalRefusal(error) || Date.now() + wait > deadline) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, wait));
    }
  }
}
