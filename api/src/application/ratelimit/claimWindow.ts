/**
 * "Only the first caller in this window": one atomic claim on `key`, on the platform's sliding-window
 * counter. Callers that arrive together are ordered by the counter, so exactly one of them wins.
 *
 * Fails open: with no limiter bound, or one that cannot be reached, the claim is granted (and the
 * failure reported), because a caller must not lose its work to an unavailable limiter.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { checkSlidingWindow, type RateLimitVerdict, type SlidingWindowEnv } from './slidingWindow';

/** Null when the claim is granted; the refusing verdict, with its retry time, when it is taken. */
export async function claimWindow(env: SlidingWindowEnv, key: string, windowMs: number): Promise<RateLimitVerdict | null> {
  try {
    const verdict = await checkSlidingWindow(env, key, 1, windowMs);
    return verdict && !verdict.allowed ? verdict : null;
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/ratelimit/claimWindow.ts', operation: 'claimWindow', level: 'warning', context: { bucket: key },
    });
    return null;
  }
}
