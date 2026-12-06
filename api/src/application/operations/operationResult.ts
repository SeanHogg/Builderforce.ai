/**
 * What an operation hands back (O20): a STRUCTURED result, never a hand-built summary string.
 * `runOperation` derives the one-line summary from it, so every operation reports in the same
 * `name=count` shape and a quiet pass stays quiet.
 */
export interface OperationResult {
  /** A summary the operation's own domain module already describes; takes precedence over `counts`. `null` = nothing worth a line. */
  summary: string | null;
  /** What the pass did, by name. Zero entries are omitted from the derived summary. */
  counts?: Record<string, number>;
  /** The sweep's own full result, for an in-process caller that needs more than the summary (never sent over the wire). */
  detail?: unknown;
}

/** A result for a pass that did nothing worth reporting. */
export const NOTHING_TO_REPORT: OperationResult = { summary: null };

/** A structured result from named counts. */
export function counted(counts: Record<string, number>): OperationResult {
  return { summary: null, counts };
}

/** The named numeric fields of a sweep's own result, as the counts an operation reports. */
export function tally<T extends object>(result: T, keys: ReadonlyArray<keyof T & string>): OperationResult {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = Number(result[key] ?? 0);
  return { summary: null, counts };
}

/** A result whose summary the domain module already describes (`describeX(result)`). */
export function described(summary: string | null): OperationResult {
  return { summary };
}

/** `k=v` for every non-zero count, or `null` when nothing happened. */
export function formatCounts(counts: Record<string, number> | undefined): string | null {
  const parts = Object.entries(counts ?? {})
    .filter(([, n]) => Number.isFinite(n) && n !== 0)
    .map(([name, n]) => `${name}=${n}`);
  return parts.length > 0 ? parts.join(' ') : null;
}

/** The one-line summary of a result. */
export function summarize(result: OperationResult): string | null {
  return result.summary ?? formatCounts(result.counts);
}
