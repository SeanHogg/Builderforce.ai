/**
 * THE stall census's read fallback (`stallCensus.ts`): a failed best-effort read degrades to its
 * stated fallback and is REPORTED (`reportedFallback`, warning level) under its own operation
 * name — never swallowed by a bare `.catch(() => …)`.
 */
import { reportedFallback } from '../observability/caughtErrorReporter';

export function censusFallback<T>(fallback: T, operation: string, context: Record<string, unknown>): (error: unknown) => T {
  return reportedFallback(fallback, { source: 'application/manager/stallCensus.ts', operation, context });
}
