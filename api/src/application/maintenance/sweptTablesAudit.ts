/**
 * Swept relations that carry an audit or compliance obligation: the agent tool-audit
 * timeline (and its daily fold) and the activity log, which is the audit trail itself.
 */
import { and, isNotNull, lt, or } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { boundedDelete } from './boundedPurge';
import { rollUpToolAudit, TOOL_AUDIT_ROLLUP_AFTER_DAYS } from './toolAuditRollup';
import { VISITOR_RETENTION_DAYS, purgeVisitorActivity } from '../marketing/visitorActivity';
import { OPERATIONAL } from './sweptTablesBounded';
import { ROLLUP_DAYS, type SweptTable } from './sweptTableTypes';
import { toolAuditDaily, toolAuditEvents } from '../../infrastructure/database/schema';

export const AUDIT_SWEPT_TABLES: readonly SweptTable[] = [
  {
    relation: 'tool_audit_events',
    connections: OPERATIONAL,
    retentionDays: 90,
    rationale:
      'Agent tool-audit timeline. The 90d window is NOT arbitrary and must not be shortened to '
      + 'save space: it is the window the SOC 2 evidence export reads (`insights/complianceInsights.ts` '
      + '→ `buildEvidencePack`, `parseDays(…, 90)`). Shrink the ROW instead (`redact`), then the '
      + 'GRAIN (`rollup`) — both below. In practice `rollup` at 45d is what bounds this relation and '
      + 'this window is the backstop that still holds if a fold ever fails.',
    purge: (db, cutoff) => boundedDelete(db, toolAuditEvents, acrossTenants(toolAuditEvents, 'scheduled_sweep', lt(toolAuditEvents.createdAt, cutoff))),
    redact: {
      afterDays: 14,
      // The compliance summary and evidence pack never read `args`/`result`, so the SOC 2
      // window is untouched by blanking them sooner; three days keeps a live run readable.
      pressureFloorDays: 3,
      rationale:
        'The verbatim tool `args`/`result` payloads. No consumer reads either column past the live '
        + 'timeline: the compliance summary and the evidence pack both project only ts, tool, category, '
        + 'agent, execution and duration. At 154 + 139 bytes average they were 186 MB of a 298 MB '
        + 'relation, so blanking them keeps the compliance evidence COMPLETE while returning ~20% of '
        + 'the entire database. The window was 30d until `rollup` arrived below and made that a dead '
        + 'knob — a fold at 30d drops the whole row first, so redaction at the same boundary would '
        + 'never have found one. 14d is the window in which anyone actually reads a payload: a live '
        + 'run, or a skip reason quoted off the lifecycle ledger.',
      run: (db, cutoff) => db.update(toolAuditEvents)
        .set({ args: null, result: null })
        .where(acrossTenants(
          toolAuditEvents, 'scheduled_sweep',
          and(
            lt(toolAuditEvents.createdAt, cutoff),
            // Only rows that still carry a payload, so a re-run is a no-op rather than
            // rewriting every old row — and its page — on every nightly tick.
            or(isNotNull(toolAuditEvents.args), isNotNull(toolAuditEvents.result)),
          ),
        )),
    },
    rollup: {
      afterDays: TOOL_AUDIT_ROLLUP_AFTER_DAYS,
      rationale:
        'Folds a day of tool calls to one row per (tenant, day, tool, category, agent) in '
        + '`tool_audit_daily`. That is exactly the grain the compliance summary and the evidence '
        + 'pack aggregate to, so volume, sensitive-action count, the per-tool/per-category/per-agent '
        + 'breakdowns and duration all come out unchanged — measured 188:1 in production '
        + '(651,664 rows → 3,464 tallies; 176 MB → 11 MB). What it gives up is citing ONE call older than the '
        + 'boundary, by which point `redact` has already emptied that row of everything but the '
        + 'dimensions the tally keeps.',
      run: (db, cutoff) => rollUpToolAudit(db, cutoff),
    },
  },
  {
    relation: 'tool_audit_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    rationale:
      'The compliance record `tool_audit_events` becomes at 45 days. Retained far LONGER than its '
      + 'source on purpose — a full annual audit period plus the lookback an auditor asks for — '
      + 'which is affordable precisely because it is ~4k rows per quarter rather than 665k. It is in '
      + 'this registry for the vacuum half as much as the purge: unlike every other member it is '
      + 'UPDATEd in place (a re-fold adds to a tally), so it accrues dead tuples without the tuning.',
    purge: (db, cutoff) => boundedDelete(db, toolAuditDaily, acrossTenants(toolAuditDaily, 'scheduled_sweep', lt(toolAuditDaily.createdAt, cutoff))),
  },
  {
    relation: 'activity_log',
    connections: OPERATIONAL,
    retentionDays: VISITOR_RETENTION_DAYS,
    // No pressure floor and NOT reclaimable: see `reclaimable` on SweptTable, and note that the
    // window below is not really this table's — it belongs to the visitor rows the
    // predicate names, and compressing it would shorten a funnel history to save space
    // on rows it is not even deleting.
    reclaimable: false,
    rationale:
      'THE AUDIT TRAIL, and the one member here that is not a pure log — which is why its '
      + '`purge` is predicate-scoped rather than age-scoped. It deletes ONLY the anonymous '
      + 'visitor journey (migration 1111) and the MACHINE lifecycle verbs (`MACHINE_LIFECYCLE_VERBS`: '
      + 'execution.*, agent.replied, manager.pass, ticket.role.dispatched — ~75% of the table, each '
      + "duplicated by its system of record), on the window declared beside the writer; every "
      + "other verb's events are kept indefinitely and this sweep never touches them. It is in the registry for the VACUUM half as much as the purge: the "
      + 'visitor purge was already deleting rows here and nothing vacuumed the relation '
      + 'afterwards, which is retention-without-a-vacuum — the exact shape that left 46k live '
      + '`manager_actions` rows inside 593 MB.',
    purge: (db, cutoff) => purgeVisitorActivity(db, cutoff),
  },
];
