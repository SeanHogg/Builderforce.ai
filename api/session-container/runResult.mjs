/**
 * How a run's page reports: it sets `window.__BF_SCHEDULED_RUN__ = { status: 'succeeded' | 'failed', detail? }`
 * (the board's `scheduledPlay.ts`, and the workforce plugin here). One poll loop for both run paths.
 */
export const RESULT_GLOBAL = '__BF_SCHEDULED_RUN__';
export const POLL_MS = 2_000;

/** The reported `{ status, detail }` (detail capped at 300), or a failure once `deadline` passes. */
export async function pollForResult(page, deadline, { pollMs = POLL_MS, ceilingDetail = 'the run passed its ceiling before it reported' } = {}) {
  while (Date.now() < deadline) {
    const result = await page.evaluate((key) => globalThis[key] ?? null, RESULT_GLOBAL).catch(() => null);
    if (result && (result.status === 'succeeded' || result.status === 'failed')) {
      return { status: result.status, detail: typeof result.detail === 'string' ? result.detail.slice(0, 300) : undefined };
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return { status: 'failed', detail: ceilingDetail };
}
