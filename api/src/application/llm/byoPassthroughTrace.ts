import type { TraceResult } from './traceLogger';

/**
 * A {@link TraceResult} for a call the gateway PASSED THROUGH on the tenant's own
 * credential (`/v1/messages` on a connected Anthropic key / subscription) — no cascade ran,
 * so there is no `ProxyResult` to trace. One dispatch, no failovers; the vendor and model
 * are exactly what the caller asked for.
 */
export function byoPassthroughTraceResult(
  args: { model: string; vendor: string; status: number; startedAt: number },
  now: number = Date.now(),
): TraceResult {
  const ok = args.status < 400;
  return {
    response: { status: args.status },
    resolvedModel: args.model,
    resolvedVendor: args.vendor,
    status: args.status,
    outcome: ok ? 'success' : 'upstream_error',
    classification: null,
    attempts: [{ model: args.model, vendor: args.vendor, status: args.status }],
    retries: 0,
    schemaRetries: 0,
    durationMs: Math.max(0, now - args.startedAt),
    candidateChain: [args.model],
  };
}
