import type { LlmUsage } from './LlmProxyService';

/** Coerce one token count to a non-negative finite integer. Upstream usage SHOULD
 *  be clean, but a vendor/stream edge (a failed turn, a malformed chunk, a synthetic
 *  retry) can surface NaN, Infinity, a negative, or a fractional value — and those
 *  must NEVER reach the billing ledger, where they poison the SUM()-based cost
 *  rollups (a single NaN makes a whole tenant/project total NaN). Floors anything
 *  non-finite or negative to 0; truncates fractions. Identity for a clean integer. */
export function clampTokenCount(n: number | undefined | null): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n as number)) : 0;
}

/** Sanitize every token field on a usage record via {@link clampTokenCount}, so the
 *  single ledger writer ({@link recordUsageRow}) and any direct snapshot writer share
 *  ONE clamp. Preserves "cache field absent" (undefined) so an upstream with no cache
 *  breakdown is not misrecorded as an explicit 0. */
export function sanitizeUsage(usage: LlmUsage): LlmUsage {
  return {
    promptTokens:     clampTokenCount(usage.promptTokens),
    completionTokens: clampTokenCount(usage.completionTokens),
    totalTokens:      clampTokenCount(usage.totalTokens),
    ...(usage.cacheReadTokens     != null ? { cacheReadTokens:     clampTokenCount(usage.cacheReadTokens) }     : {}),
    ...(usage.cacheCreationTokens != null ? { cacheCreationTokens: clampTokenCount(usage.cacheCreationTokens) } : {}),
    ...(usage.reasoningTokens     != null ? { reasoningTokens:     clampTokenCount(usage.reasoningTokens) }     : {}),
    // A vendor's billed USD is a money figure, not a count: kept as given when finite and non-negative.
    ...(typeof usage.billedCostUsd === 'number' && Number.isFinite(usage.billedCostUsd) && usage.billedCostUsd >= 0
      ? { billedCostUsd: usage.billedCostUsd } : {}),
  };
}

/** A nullable per-turn measurement (turn index, tool-schema tokens): clamped like a
 *  token count when present, NULL — "not measured" — when absent. */
export function clampOptionalCount(n: number | null | undefined): number | null {
  return n == null ? null : clampTokenCount(n);
}
