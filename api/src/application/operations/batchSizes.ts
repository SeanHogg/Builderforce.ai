/**
 * How many rows one pass of an operation handles before it stops and reports the rest as pending
 * (O8: this replaces the per-file `MAX_*_PER_TICK` constants, docs/specs/zero-cost-platform.md §0.3).
 *
 * ONE table, keyed by operation key. Two readers, no copy:
 *   • the registry entry sets `batchSize: BATCH_SIZES['<key>']`, and `runOperation` hands it to the
 *     body as `ctx.batchSize`, which the body passes to its sweep;
 *   • a sweep called outside an operation (a test, another sweep) defaults to the same entry.
 *
 * A sweep with several independent ceilings (the manager pass) keeps those local: only the ONE
 * "rows per pass" limit an operator would tune lives here.
 */
export const BATCH_SIZES = {
  'auto-exec': 400,
  'backlog-disposition': 50,
  'byo-health': 2_000,
  'canvas-triggers': 500,
  'collections': 500,
  'deferred-dispatch': 25,
  'job-board-applicant-import': 60,
  'lens-snapshots': 100,
  'manager': 200,
  'pr-conduct': 20,
  'pr-merge': 200,
  'plan-change-notice': 500,
  'plan-price-migrate': 200,
  'pr-ticket-reconciler': 10,
  'publisher-domains': 50,
  'release-digest': 2_000,
  'repo-activity': 25,
  'repo-delivery': 25,
  'run-outcome-labels': 200,
  'sequence-cadence': 40,
} as const;

export type BatchSizedOperation = keyof typeof BATCH_SIZES;
