/**
 * How many rows one pass of an operation handles before it stops and reports the rest as pending
 * (O8: this replaces the per-file `MAX_*_PER_TICK` constants, docs/specs/zero-cost-platform.md §0.3).
 *
 * ONE table, keyed by operation key. Two readers, no copy:
 *   • the registry entry sets `batchSize: BATCH_SIZES['<key>']`, and `runOperation` hands it to the
 *     body as `ctx.batchSize`, which the body passes to its sweep;
 *   • a sweep called outside an operation (a test, another sweep) defaults to the same entry.
 *
 * A sweep with several independent ceilings (the manager pass) states ALL of them here, under the
 * name each constant had when it lived in its own file (`MAX_TRIAGE_PER_RUN`, `MAX_AUDITS_PER_RUN`…), so
 * "what are the limits" has one answer; a module that other code or a test imports by the old name keeps
 * that export as an alias of the entry (`export { x as MAX_FOO }`), so only one number exists.
 */
import { TENANT_DISPATCHES_PER_WINDOW } from '../ratelimit/tenantWindows';

/** The share of a tenant's per-tick dispatch ceiling that one project's triage may claim in one pass. */
export const TRIAGE_PROJECT_DISPATCH_SHARE = 0.4;

export const BATCH_SIZES = {
  // ── sub-limits: one entry per former `MAX_*_PER_*` constant, under its former name ──────────
  MAX_CONNECTIONS_PER_PASS: 500,
  MAX_URL_RESOLUTIONS_PER_SWEEP: 20,
  /** LLM calls per manager run; the rest fall back to the free heuristic. */
  MAX_AI_SCORES_PER_RUN: 8,
  MAX_ASSIGNMENTS_PER_RUN: 15,
  MAX_DISPATCHES_PER_RUN: 12,
  MAX_AUDITS_PER_RUN: 40,
  /** Coordinator ticks per pass: each can rewind a lane and start a run, so they are paced. */
  MAX_REMEDIATIONS_PER_RUN: 10,
  MAX_HIRES_PER_PASS: 2,
  MAX_FINDINGS_PER_PASS: 2,
  MAX_TRIAGE_PER_RUN: 60,
  /** A project's triage share of the tenant's per-tick dispatch ceiling (never fewer than 3). */
  MAX_TRIAGE_DISPATCHES_PER_RUN: Math.max(3, Math.ceil(TENANT_DISPATCHES_PER_WINDOW * TRIAGE_PROJECT_DISPATCH_SHARE)),
  MAX_ACTIVE_SITES_PER_RUN: 2_000,
  MAX_GRANTED_MERGES_PER_TICK: 3,
  MAX_CENSORED_PER_PASS: 2_000,
  /** Per-tenant ceiling across all dispatching sweeps in one operation run (the dispatch window's size). */
  MAX_TENANT_DISPATCHES_PER_TICK: TENANT_DISPATCHES_PER_WINDOW,
  MAX_TENANTS_PER_RUN: 400,
  MAX_RESUMES_PER_PASS: 200,
  /** Rows per keyset page for a sweep that must read its WHOLE set (`readAllKeysetPages`). */
  SWEEP_PAGE_ROWS: 500,
  // ── per-operation batch sizes (the registry entry's `batchSize`) ───────────────────────────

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
