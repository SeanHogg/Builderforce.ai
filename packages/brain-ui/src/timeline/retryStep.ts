/**
 * The `run.retry` trace step: the shared kernel's ONE record that a truncated or
 * malformed model turn was retried (`{ reason, attempt, max, finishReason, model }`).
 * It renders as a muted line INSIDE the turn's executions group, only while the
 * "Show execution steps" preference is on. Always in the trace and diagnostics.
 *
 * Pure: no React.
 */

export const RETRY_STEP_LABEL = 'run.retry';

export type RetryReason = 'truncated' | 'malformed';

export interface RetryFacts {
  reason: RetryReason;
  attempt: number;
  max: number;
}

/** The catalog strings a retry line is composed from (`brain.timeline.retry*`). */
export interface RetryLabels {
  /** Must contain `{attempt}` and `{max}`. */
  retryTruncated: string;
  /** Must contain `{attempt}` and `{max}`. */
  retryMalformed: string;
}

export const DEFAULT_RETRY_LABELS: RetryLabels = {
  retryTruncated: 'Response hit the output limit — retrying in smaller steps ({attempt} of {max})',
  retryMalformed: 'Unreadable tool call — asking again ({attempt} of {max})',
};

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** The retry a step's result records, or null when it is not a readable one. */
export function retryOf(result: unknown): RetryFacts | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (r.reason !== 'truncated' && r.reason !== 'malformed') return null;
  const attempt = count(r.attempt);
  if (attempt === 0) return null;
  return { reason: r.reason, attempt, max: Math.max(count(r.max), attempt) };
}

/** The reader's line for a retry, in the catalog's words. */
export function retryLine(retry: RetryFacts, labels: RetryLabels): string {
  const template = retry.reason === 'truncated' ? labels.retryTruncated : labels.retryMalformed;
  return template.replace('{attempt}', String(retry.attempt)).replace('{max}', String(retry.max));
}
