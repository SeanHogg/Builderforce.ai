/**
 * readJsonResponse — THE reader for an OUTBOUND response body (D3), the counterpart of `readJsonBody`
 * (inbound request bodies, `domain/shared/json.ts`).
 *
 * Roughly sixty call sites each wrote a catch-to-null around `res.json()` to read a provider answer
 * (GitHub, GitLab, Bitbucket, DoH, Roblox, YouTube, the sandbox…). The tolerance is right — a provider's error page
 * must not throw out of a use case — but the swallow was silent. Here the tolerance is kept and the failure is
 * REPORTED where it is anomalous:
 *
 *   - a non-ok response with an unreadable body is the normal shape of a provider error page → `null`, not reported;
 *   - an ok response whose body does not parse (other than a 204/205 or an empty body) → `null`, reported as a warning.
 *
 * The caller states the expected shape (`readJsonResponse<{ id?: number }>(res)`) and what `null` means to it.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';

export interface ReadJsonResponseOptions {
  /** The calling module path, as `reportCaughtError` wants it. Defaults to this module. */
  source?: string;
  /** The calling operation name, as `reportCaughtError` wants it. */
  operation?: string;
}

const NO_CONTENT_STATUSES: ReadonlySet<number> = new Set([204, 205]);

/** A `Response`, or any body that reads like one (an R2 object body has `json()` but no status). */
export type JsonReadable = Pick<Response, 'json'> & Partial<Pick<Response, 'ok' | 'status'>>;

export async function readJsonResponse<T = unknown>(
  res: JsonReadable,
  options: ReadJsonResponseOptions = {},
): Promise<T | null> {
  try {
    return (await res.json()) as T | null;
  } catch (error) {
    // An empty success (no content) and a provider's non-JSON error page are expected, not incidents.
    if (res.ok === false || (res.status !== undefined && NO_CONTENT_STATUSES.has(res.status))) return null;
    reportCaughtError(error, {
      source: options.source ?? 'application/shared/readJsonResponse.ts',
      operation: options.operation ?? 'readJsonResponse',
      level: 'warning',
      context: { status: res.status },
    });
    return null;
  }
}
