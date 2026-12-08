/**
 * SWEPT_TABLES — the append-only diagnostic/telemetry relations the platform
 * maintains on a schedule, declared ONCE.
 *
 * WHY A REGISTRY. Two sweeps act on exactly the same set of tables and used to
 * name them separately: {@link runRetentionPurge} deletes rows past their window,
 * and the table-maintenance sweep vacuums the space those deletes free. A table
 * added to one list and forgotten in the other is the failure this prevents —
 * retention without a vacuum caps row COUNT while the on-disk size keeps climbing
 * (the `manager_actions` case: 46k live rows in a 593 MB relation), and a vacuum
 * without retention has nothing to reclaim.
 *
 * MEMBERSHIP IS THE PERMISSION, AND IT GRANTS TWO THINGS SEPARATELY. Almost
 * everything here is a diagnostic/event log with no business records and a
 * best-effort writer, which is what makes both operations safe: deletion never
 * cascades to domain data, and an exclusive-lock rewrite can briefly block writers
 * that are explicitly allowed to fail. Two entries qualify for only part of that and
 * say so in their own declaration rather than by sitting outside the registry:
 * `activity_log` is the audit trail, so its `purge` is a PREDICATE naming only the
 * anonymous visitor rows and it is `reclaimable: false` (vacuumed, never rewritten);
 * `llm_usage_log` is the billing ledger, so it is bounded by a `rollup` and its
 * `retentionDays` is a three-year backstop rather than the policy. Domain data with a
 * row-level expiry (lapsed agent memories) remains deliberately OUT — it is purged by
 * its own policy in retentionPurge.ts and never rewritten.
 *
 * The sync receipt journal is the named exception (migration 1247): `sync_events`
 * (90d) and `sync_changes` (30d) are registered in `sweptTablesSync.ts`. A purge of
 * those rows is NOT an idempotent replay — after `sync_events` is purged, the same
 * event id is a NEW event, not a silent duplicate. `sync_records` and
 * `sync_entity_mappings` stay out; they are not disposable.
 *
 * CROSS-TENANT BY CONSTRUCTION. A retention window is a platform policy, not a
 * tenant one, so these deletes deliberately carry no tenant predicate — declared as
 * `acrossTenants(t, 'scheduled_sweep', …)` on the six relations that own a
 * `tenantId`, which states the reason in the statement instead of filing a
 * deliberate decision in the frozen-debt baseline beside the accidents.
 *
 * WHERE ENTRIES LIVE. The entry shape is `sweptTableTypes.ts`; the entries themselves
 * are declared one module per concern and concatenated here:
 * `sweptTablesLlm` (gateway trace/ledger/errors), `sweptTablesAudit` (tool audit,
 * activity log), `sweptTablesPlatformFeeds` (primary-endpoint event feeds),
 * `sweptTablesInsights` (replay), `sweptTablesSync` (receipt journal) and
 * `sweptTablesBounded` (feeds that had no window, expired credentials).
 *
 * ADDING A LOG TABLE: append an entry to the module for its concern. Retention, vacuum
 * and the per-table autovacuum tuning guard (`npm run check:swept-tables`) all pick it
 * up — add a new module to that guard's list if you create one.
 */
import { LLM_SWEPT_TABLES } from './sweptTablesLlm';
import { AUDIT_SWEPT_TABLES } from './sweptTablesAudit';
import { PLATFORM_FEED_SWEPT_TABLES } from './sweptTablesPlatformFeeds';
import { INSIGHTS_SWEPT_TABLES } from './sweptTablesInsights';
import { SYNC_SWEPT_TABLES } from './sweptTablesSync';
import { BOUNDED_TELEMETRY_TABLES, EXPIRED_CREDENTIAL_TABLES, RUN_DELTA_TABLES, RUN_OUTCOME_TABLES } from './sweptTablesBounded';
import type { SweptConnection, SweptTable } from './sweptTableTypes';

export type { SweptConnection, SweptTable } from './sweptTableTypes';

export const SWEPT_TABLES: readonly SweptTable[] = [
  ...LLM_SWEPT_TABLES,
  ...PLATFORM_FEED_SWEPT_TABLES,
  ...AUDIT_SWEPT_TABLES,
  ...INSIGHTS_SWEPT_TABLES,
  ...SYNC_SWEPT_TABLES,
  // Append-only feeds that had no window, and credentials past their expiry — declared in
  // their own module so the registry stays a contract, not an inventory.
  ...BOUNDED_TELEMETRY_TABLES,
  ...RUN_DELTA_TABLES,
  ...RUN_OUTCOME_TABLES,
  ...EXPIRED_CREDENTIAL_TABLES,
];

/**
 * The relations on one connection the weekly rewrite may take an exclusive lock on.
 *
 * Narrower than the registry itself, on purpose. "What does the daily plain VACUUM
 * cover" is every member, and `runTableVacuum` answers it by walking `SWEPT_TABLES`
 * directly — there was a `sweptRelations()` helper for that question with no callers
 * left, so it is gone rather than kept as a second way to say `SWEPT_TABLES`. This
 * answers the different question: what may be REWRITTEN. See {@link SweptTable.reclaimable}.
 */
export function reclaimableRelations(connection: SweptConnection): string[] {
  return SWEPT_TABLES
    .filter((t) => t.connections.includes(connection) && t.reclaimable !== false)
    .map((t) => t.relation);
}
