/**
 * PRD 51 D3 at the gateway: a `byo_pool` turn that was held to its FIRST account (the person's
 * "Auto-select another model on failover" is off) and then failed must not look like a generic
 * rate limit. The failure body is stamped `code: FAILOVER_DISABLED` + `reason: auto_select_off`,
 * which the client maps to its remedy banner (turn auto-select on, or pick another model).
 *
 * Stamped only when the rotation gate ACTUALLY cut the chain: a one-account chain had nothing to
 * fail over to, so its failure is the plain upstream error.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ProxyResult } from './proxyTypes';

export const FAILOVER_DISABLED_CODE = 'FAILOVER_DISABLED';
export const FAILOVER_DISABLED_REASON = 'auto_select_off';

/** True when the first-account gate dropped at least one candidate that would have been tried. */
export function rotationWasCut(fullChainLength: number, walkedChainLength: number): boolean {
  return fullChainLength > 1 && walkedChainLength < fullChainLength;
}

/**
 * Re-issue a failed result with `error.code` / `error.reason` stamped. Any result that is not a
 * JSON error envelope is returned untouched (and the unreadable body reported, never skipped).
 */
export async function stampFailoverDisabled(result: ProxyResult): Promise<ProxyResult> {
  if (result.response.status < 400) return result;
  try {
    const parsed = await result.response.clone().json() as { error?: Record<string, unknown> };
    const error = parsed && typeof parsed.error === 'object' && parsed.error ? parsed.error : null;
    if (!error) return result;
    const body = JSON.stringify({
      ...parsed,
      error: { ...error, code: FAILOVER_DISABLED_CODE, reason: FAILOVER_DISABLED_REASON },
    });
    const headers = new Headers(result.response.headers);
    headers.delete('content-length');
    result.response = new Response(body, { status: result.response.status, headers });
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/proxyFailoverDisabled.ts', operation: 'stampFailoverDisabled' });
  }
  return result;
}
