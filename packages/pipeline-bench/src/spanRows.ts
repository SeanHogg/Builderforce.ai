/**
 * spanRows — what a host WROTE to persist a run's telemetry, as the efficiency rules count it (`telemetryWrites`). ONE rule for
 * every driver that reads its rows back (the on-prem relay's audit events, the cloud's timeline rows): a sub-agent's span
 * (labelled `child`, or at a lineage depth > 0) is its own run's, not the owner's. Pure.
 */
import { WORKFLOW_AUDIT_CATEGORY } from "@builderforce/agent-run";

/** One persisted row as a driver reads it back: its category and its args, already parsed from JSON when they were stored as text. */
export interface PersistedSpanRow {
  category?: string | null;
  args?: unknown;
}

/** Whether a persisted span row's args are the OWNER run's: no sub-agent `child` label, no lineage depth > 0. */
export function isOwnRunSpan(span: unknown): boolean {
  const s = span as { child?: unknown; depth?: unknown } | null | undefined;
  if (s?.child !== undefined) return false;
  return typeof s?.depth !== "number" || s.depth <= 0;
}

/** The workflow span rows the host persisted for the OWNER run (a sub-agent's are excluded, by {@link isOwnRunSpan}). */
export function ownSpanRows(rows: readonly PersistedSpanRow[]): number {
  return rows.filter((row) => row.category === WORKFLOW_AUDIT_CATEGORY && isOwnRunSpan(row.args)).length;
}
