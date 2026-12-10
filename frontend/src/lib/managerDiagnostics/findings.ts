/**
 * Name the likely causes, ranked, instead of leaving the reader to correlate a policy
 * table against a stats tile against a run-task list.
 *
 * Ordered most-actionable first within severity. Every finding is derived ONLY from data
 * on the wire — nothing here guesses. The derivation is split by what each group judges
 * (passes, stalls, throughput, gates); this runs them in their report order and returns
 * the buckets critical → warning → info.
 */
import { createFindingsContext } from './findingsContext';
import { gateFindings } from './findingsGates';
import { passFindings } from './findingsPasses';
import { stallFindings } from './findingsStalls';
import { throughputFindings } from './findingsThroughput';
import type { ManagerDiagnosticsInput, ManagerFinding } from './model';

export function managerFindings(input: ManagerDiagnosticsInput, nowMs: number | null): ManagerFinding[] {
  const ctx = createFindingsContext(input, nowMs);
  passFindings(ctx);
  stallFindings(ctx);
  throughputFindings(ctx);
  gateFindings(ctx);
  return [...ctx.out.critical, ...ctx.out.warning, ...ctx.out.info];
}
