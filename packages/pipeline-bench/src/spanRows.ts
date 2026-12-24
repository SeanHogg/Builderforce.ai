/**
 * spanRows — what a host WROTE to persist a run's telemetry, as the efficiency rules count it (`telemetryWrites`), and the span
 * metrics a host READ BACK, as the run's own trace would carry them. ONE rule for every driver that reads its rows back (the
 * on-prem relay's audit events, the cloud's timeline rows): a sub-agent's span (labelled `child`, or at a lineage depth > 0) is
 * its own run's, not the owner's. Pure.
 */
import { inOpenOrder, WORKFLOW_AUDIT_CATEGORY } from "@builderforce/agent-run";

/** One persisted row as a driver reads it back: its category and its args, already parsed from JSON when they were stored as text. */
export interface PersistedSpanRow {
  category?: string | null;
  args?: unknown;
}

/** Whether a span (a persisted row's args, or a read-back metric) is the OWNER run's: no sub-agent `child` label, no lineage depth > 0. */
export function isOwnRunSpan(span: unknown): boolean {
  const s = span as { child?: unknown; depth?: unknown } | null | undefined;
  if (s?.child !== undefined) return false;
  return typeof s?.depth !== "number" || s.depth <= 0;
}

/** The workflow span rows the host persisted for the OWNER run (a sub-agent's are excluded, by {@link isOwnRunSpan}). */
export function ownSpanRows(rows: readonly PersistedSpanRow[]): number {
  return rows.filter((row) => row.category === WORKFLOW_AUDIT_CATEGORY && isOwnRunSpan(row.args)).length;
}

/** The fields {@link ownRunSpans} reads from a read-back span metric. */
export interface ReadBackSpan {
  stage: string;
  operation?: string;
  startedAt: number;
  depth?: number;
  /** The metric's id (`<startedAt>:<sequence>`): its sequence orders spans that OPENED in the same millisecond. */
  id?: string;
  /** `running` marks a span's OPEN row (a host reads back the open row and the close row of one span, under one id). */
  status?: string;
}

const isTop = (m: ReadBackSpan, stage: string): boolean => m.stage === stage && m.operation === undefined;
/** What the terminal settle closes BEFORE the delivered evidence is computed: its own operations and the grade. */
const beforeEvidence = (m: ReadBackSpan): boolean => (m.stage === "settle" && m.operation !== undefined) || m.stage === "grade";

/**
 * The read-back span metrics the run's OWN delivered trace holds, so the bench fallback and the delivered trace of one run match:
 *
 * - the owner's CLOSED spans only ({@link isOwnRunSpan}; a span's `running` open row is not a second span: counted as one, the
 *   terminal settle's open row read as an earlier "non-terminal" settle and dropped everything that settle closed);
 * - nothing that opened between a NON-terminal settle and the next tick's `start`: the collector marks the state between ticks
 *   there, so that settle's own operations, a paused tick's `settled` close-out and a host's `host_settle` are never collected;
 * - of what opened after the FINAL settle opened, only what that settle closes before the delivered evidence is computed (its
 *   operations and the grade): never the terminal `settle` stage span itself, the `outcome` span (the row's delivery), a failed
 *   run's close-out, or the host's `host_settle` (it runs once the run returned).
 *
 * Spans are ordered by when they OPENED: agent-run's `inOpenOrder`, the order `runTraceOfMetrics` reads them in (start time, and the
 * id's per-isolate sequence only within one millisecond). The result keeps the input order.
 */
export function ownRunSpans<T extends ReadBackSpan>(metrics: readonly T[]): T[] {
  const own = metrics.filter((m) => m.status !== "running" && isOwnRunSpan(m));
  const position = new Map<T, number>(inOpenOrder(own).map((m, index) => [m, index]));
  const openedAt = (m: T): number => position.get(m)!;
  const settles = own.filter((m) => isTop(m, "settle")).map(openedAt).sort((a, b) => a - b);
  const starts = own.filter((m) => isTop(m, "start")).map(openedAt).sort((a, b) => a - b);
  const finalSettle = settles.at(-1) ?? Infinity;
  // Each non-terminal settle opens a between-ticks gap, closed by the next tick's `start`.
  const gaps = settles.slice(0, -1).map((from) => [from, starts.find((s) => s > from) ?? Infinity] as const);
  return own.filter((m) => {
    if (isTop(m, "settle") || isTop(m, "outcome") || m.operation === "host_settle") return false;
    const at = openedAt(m);
    if (gaps.some(([from, to]) => at > from && at < to)) return false;
    if (at > finalSettle) return beforeEvidence(m);
    return true;
  });
}
