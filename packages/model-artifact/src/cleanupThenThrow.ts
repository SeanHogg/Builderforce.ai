/**
 * The ONE "clean up, then fail with the REAL error" rule every download door applies: whatever a
 * failure leaves open (a response body nothing will read, a save target, an export's files) is
 * cleaned up FIRST, and only then is the original failure thrown. A cleanup that itself fails is
 * REPORTED, never thrown: the failure is the error that surfaces, never the cleanup's.
 */

/** The default report of a cleanup that failed after the real failure. */
export const reportCleanupFailure = (error: unknown): void => {
  console.warn('model-artifact: cleaning up after a failed download failed', error);
};

/**
 * Run `cleanup` and then throw `failure`. A cleanup failure goes to `report` (default
 * {@link reportCleanupFailure}).
 */
export async function cleanUpThenThrow(failure: unknown, cleanup: () => Promise<unknown> | undefined, report: (e: unknown) => void = reportCleanupFailure): Promise<never> {
  try {
    await cleanup();
  } catch (e) {
    report(e);
  }
  throw failure;
}

/** The part of a `Response` {@link cancelBodyThenThrow} reads. */
export interface CancellableBody {
  readonly body: { cancel(reason?: unknown): Promise<void> } | null;
}

/**
 * Refuse a response nothing will read: cancel its body (with `error` as the reason — the
 * connection is released, the transfer stops) and then throw `error`. A response with no body
 * just throws.
 */
export function cancelBodyThenThrow(res: CancellableBody, error: unknown, report?: (e: unknown) => void): Promise<never> {
  return cleanUpThenThrow(error, () => res.body?.cancel(error), report);
}
