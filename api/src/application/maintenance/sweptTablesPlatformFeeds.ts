/**
 * Swept relations that are the platform's own append-only event feeds on the primary
 * endpoint: QA/error telemetry, manager decisions, PR reconciliation snapshots, the
 * lifecycle outbox, rollback records, presence signals and connector sync logs.
 */
import { and, eq, lt } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { boundedDelete } from './boundedPurge';
import type { SweptTable } from './sweptTableTypes';
import {
  activitySignals,
  errorEvents,
  executionLifecycleOutbox,
  executionRollbacks,
  integrationSyncLogs,
  managerActions,
  prReconciliationErrors,
  prReconciliationItems,
  prReconciliationRuns,
  qaJourneyEvents,
} from '../../infrastructure/database/schema';

export const PLATFORM_FEED_SWEPT_TABLES: readonly SweptTable[] = [
  {
    relation: 'qa_journey_events',
    connections: ['primary'],
    retentionDays: 90,
    pressureFloorDays: 14,
    rationale: 'QA journey telemetry, swept on the same window as the other event streams.',
    purge: (db, cutoff) => boundedDelete(db, qaJourneyEvents, acrossTenants(qaJourneyEvents, 'scheduled_sweep', lt(qaJourneyEvents.ts, cutoff))),
  },
  {
    relation: 'error_events',
    connections: ['primary'],
    retentionDays: 90,
    pressureFloorDays: 45,
    rationale:
      'Raw Quality error events — group aggregates (error_groups) are kept forever, only the raw stream is '
      + "swept. 90d is safely > the consumption meter's month-to-date window, so error-event billing is "
      + 'never affected by the purge.',
    purge: (db, cutoff) => boundedDelete(db, errorEvents, acrossTenants(errorEvents, 'scheduled_sweep', lt(errorEvents.createdAt, cutoff))),
  },
  {
    relation: 'manager_actions',
    connections: ['primary'],
    retentionDays: 30,
    pressureFloorDays: 7,
    rationale:
      'The manager-decision FEED (cron + "Run manager now" telemetry) — the platform\'s highest-write '
      + 'table and the one that proved this registry necessary: it had retention but no vacuum, so 46k '
      + 'live rows sat inside 593 MB of page bloat autovacuum never returned to the OS.',
    purge: (db, cutoff) => boundedDelete(db, managerActions, acrossTenants(managerActions, 'scheduled_sweep', lt(managerActions.createdAt, cutoff))),
  },
  {
    relation: 'pr_reconciliation_items',
    connections: ['primary'],
    retentionDays: 14,
    pressureFloorDays: 3,
    rationale:
      'The PR reconciler stores a FULL snapshot of every open PR on every run, and the sweep '
      + 're-runs a repo every ~4 minutes — 868 runs/day, ~725 rows each. That wrote 1.42M rows '
      + 'covering only 758 distinct PRs and made this the largest object in the database at '
      + '1.84 GB (66% of it) with no retention policy at all. The read surface is far narrower '
      + 'than the window: items are only ever fetched for ONE run id, and the run list itself '
      + 'returns the 25 most recent (100 max) — a few hours of history. 14d is therefore ~50x '
      + 'what any consumer can reach, and still bounds the table at roughly 180k rows.',
    purge: (db, cutoff) => boundedDelete(db, prReconciliationItems, acrossTenants(prReconciliationItems, 'scheduled_sweep', lt(prReconciliationItems.createdAt, cutoff))),
  },
  {
    relation: 'pr_reconciliation_errors',
    connections: ['primary'],
    retentionDays: 14,
    pressureFloorDays: 3,
    rationale: 'Per-run reconciliation failures, read from the same run-scoped diagnostics view as the items above — same window.',
    purge: (db, cutoff) => boundedDelete(db, prReconciliationErrors, acrossTenants(prReconciliationErrors, 'scheduled_sweep', lt(prReconciliationErrors.createdAt, cutoff))),
  },
  {
    relation: 'pr_reconciliation_runs',
    connections: ['primary'],
    retentionDays: 14,
    pressureFloorDays: 3,
    // Purged LAST of the three: items and errors both cascade from this row, so deleting
    // the parent first would make the two sweeps above no-ops and hide a growing child
    // table behind a run count that looks healthy.
    rationale: 'The run header for the two relations above. Same window, so a run and its findings expire together.',
    purge: (db, cutoff) => boundedDelete(db, prReconciliationRuns, acrossTenants(prReconciliationRuns, 'scheduled_sweep', lt(prReconciliationRuns.startedAt, cutoff))),
  },
  {
    relation: 'execution_lifecycle_outbox',
    connections: ['primary'],
    retentionDays: 30,
    pressureFloorDays: 3,
    // The ONE entry here whose purge is not purely age-based, and it must stay that way:
    // this is a delivery outbox, not a pure log. A `pending` or `processing` row is work
    // that has not happened yet, so age alone must never delete it — only a row the
    // dispatcher already marked `done` is spent and safe to drop.
    rationale:
      'Spent execution-lifecycle events. 72k of its 80k rows are `done` and hold 49 MB that '
      + 'nothing reads once delivered; the undelivered remainder is deliberately never swept.',
    purge: (db, cutoff) => boundedDelete(db, executionLifecycleOutbox, acrossTenants(
      executionLifecycleOutbox, 'scheduled_sweep',
      and(eq(executionLifecycleOutbox.status, 'done'), lt(executionLifecycleOutbox.createdAt, cutoff)),
    )),
  },
  {
    relation: 'execution_rollbacks',
    connections: ['primary'],
    retentionDays: 30,
    pressureFloorDays: 7,
    rationale:
      'Undo records for a cloud run (`undo_payload` jsonb is most of the 24 MB). Nothing '
      + 'references this table, and a rollback is only ever actioned while the run it undoes is '
      + 'recent — every one of its 18,199 rows was already older than 30d, the residue of the '
      + 'runaway dispatch loop. Safe to sweep: the `executions` row it points at is untouched, '
      + 'and that FK is ON DELETE SET NULL in the other direction only.',
    purge: (db, cutoff) => boundedDelete(db, executionRollbacks, acrossTenants(executionRollbacks, 'scheduled_sweep', lt(executionRollbacks.createdAt, cutoff))),
  },
  {
    relation: 'activity_signals',
    connections: ['primary'],
    retentionDays: 30,
    pressureFloorDays: 7,
    rationale:
      'Raw presence/engagement telemetry — 90% of it `heartbeat`, whose only consumer is the '
      + '"who is active now" read. The contributor rollups are materialised elsewhere and do not '
      + 'read this stream retrospectively, so the 90d window it started on bought nothing; 30d '
      + 'matches how far back presence is ever asked about.',
    purge: (db, cutoff) => boundedDelete(db, activitySignals, acrossTenants(activitySignals, 'scheduled_sweep', lt(activitySignals.createdAt, cutoff))),
  },
  {
    relation: 'integration_sync_logs',
    connections: ['primary'],
    retentionDays: 90,
    pressureFloorDays: 14,
    rationale: 'Per-sync connector run log, read only while diagnosing a failing integration. Aged by `started_at` — the row is written when the sync begins.',
    purge: (db, cutoff) => boundedDelete(db, integrationSyncLogs, acrossTenants(integrationSyncLogs, 'scheduled_sweep', lt(integrationSyncLogs.startedAt, cutoff))),
  },
];
