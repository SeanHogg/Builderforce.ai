/**
 * Swept relations written by the LLM gateway and its error stream: the per-call
 * trace, the billing ledger, ingestion metering, failover/health history and the
 * platform's own exception log. All live on the operational endpoint.
 */
import { and, isNotNull, lt, or } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { boundedDelete } from './boundedPurge';
import { rollUpLlmUsage, LLM_USAGE_ROLLUP_AFTER_DAYS } from './llmUsageRollup';
import { OPERATIONAL } from './sweptTablesBounded';
import { ROLLUP_DAYS, type SweptTable } from './sweptTableTypes';
import {
  apiErrorLog,
  ingestionUsageLog,
  llmFailoverLog,
  llmHealthProbes,
  llmTraces,
  llmUsageLog,
} from '../../infrastructure/database/schema';

export const LLM_SWEPT_TABLES: readonly SweptTable[] = [
  {
    relation: 'llm_traces',
    connections: OPERATIONAL,
    retentionDays: 30,
    pressureFloorDays: 7,
    // The one relation here that is UPDATEd after insert (a stream finalises its row),
    // which is why migration 1104 gives it a fillfactor and the others none.
    rationale: 'Per-call LLM trace stream; the cost panels never look further back than 30d.',
    purge: (db, cutoff) => boundedDelete(db, llmTraces, acrossTenants(llmTraces, 'scheduled_sweep', lt(llmTraces.createdAt, cutoff))),
    redact: {
      afterDays: 7,
      // One day of bodies under pressure: enough to debug the incident that is happening
      // now, which is the only reason anyone opens a body at all.
      pressureFloorDays: 1,
      rationale:
        'The verbatim `request_body` (the whole message array), `response_body` and the per-attempt '
        + '`attempts` blob. This relation is the operational endpoint what `tool_audit_events` is to the '
        + 'primary one: the ROW is narrow and cheap — identity, routing chain, status, timings, tokens — '
        + 'and three text columns beside it were the entire cost, because every LLM call on every surface '
        + "writes one and an agentic turn's request body IS the context window. "
        + 'Nothing reads either body past the live-debugging window: the cost panels, the per-run token '
        + 'breakdown and the routing diagnostics all project the narrow columns, and `request_shape` — '
        + 'kept — is the compact summary of the request a superadmin actually reasons about. So the same '
        + 'trade `tool_audit_events` already makes applies here: blank the payload, keep the trace '
        + 'COMPLETE as a routing record for its full 30 days at a fraction of the width. '
        + '7d is the window in which anyone opens a body at all — a live incident, or a cascade that '
        + 'misbehaved this week.',
      run: (db, cutoff) => db.update(llmTraces)
        .set({ requestBody: null, responseBody: null, attempts: null })
        .where(acrossTenants(
          llmTraces, 'scheduled_sweep',
          and(
            lt(llmTraces.createdAt, cutoff),
            // Only rows that still carry a payload, so a re-run is a no-op rather than
            // rewriting every old row — and its page — on every nightly tick.
            or(isNotNull(llmTraces.requestBody), isNotNull(llmTraces.responseBody), isNotNull(llmTraces.attempts)),
          ),
        )),
    },
  },
  {
    relation: 'llm_usage_log',
    connections: OPERATIONAL,
    retentionDays: 1200,
    // NO pressure floor, deliberately. This is the billing ledger, and "the database is
    // getting full" is never a reason to shorten how long the platform can answer what a
    // customer was charged. The relation is bounded by the FOLD below instead, which
    // costs no figure anything.
    rationale:
      'The billing ledger — a row per LLM call, on every surface, and the operational '
      + "endpoint's steadiest unbounded grower. It had NO entry here at all: no purge and, "
      + 'just as expensive, no vacuum, so its pages only ever extended. The window is long '
      + 'on purpose (a shade over three years) and is a BACKSTOP rather than the policy: '
      + 'what actually bounds this relation is `rollup`, which costs no reader a figure, '
      + 'and by the time a folded tally is this old every consumer of it is long gone.',
    purge: (db, cutoff) => boundedDelete(db, llmUsageLog, acrossTenants(llmUsageLog, 'scheduled_sweep', lt(llmUsageLog.createdAt, cutoff))),
    rollup: {
      afterDays: LLM_USAGE_ROLLUP_AFTER_DAYS,
      rationale:
        'Folds a day of calls IN PLACE to one row per (tenant, user, model, project, task, '
        + 'execution, chat, …) — the same relation, not a sibling table, because thirty-odd '
        + 'readers aggregate this one and a tally they did not know about would make every '
        + 'long-window cost figure silently under-report. Every dimension they group by and '
        + 'every quantity they sum survives; what goes is `trace_id` (dangling anyway once '
        + '`llm_traces` is purged at 30d), `idempotency_key` (a 10-minute guard), `metadata`, '
        + 'and the row COUNT — which is why `calls` is a column and why request counts read '
        + 'through `usageRequestCount()`.',
      run: (db, cutoff) => rollUpLlmUsage(db, cutoff),
    },
  },
  {
    relation: 'ingestion_usage_log',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 45,
    rationale:
      'The non-token half of the consumption meter — bytes processed per repo import / '
      + 'integration sync. Narrow rows and a far lower write rate than the token ledger '
      + 'beside it, but it was unswept for the same reason and on the same endpoint. 400d '
      + 'keeps a full annual comparison of ingestion volume; the floor stays well clear of '
      + "the meter's month-to-date window, so a compressed sweep can never disturb an "
      + 'allowance that is still being counted.',
    purge: (db, cutoff) => boundedDelete(db, ingestionUsageLog, acrossTenants(ingestionUsageLog, 'scheduled_sweep', lt(ingestionUsageLog.createdAt, cutoff))),
  },
  {
    relation: 'llm_failover_log',
    connections: OPERATIONAL,
    retentionDays: 30,
    pressureFloorDays: 7,
    rationale: 'Routing failover events, read only while diagnosing a live routing incident.',
    purge: (db, cutoff) => boundedDelete(db, llmFailoverLog, acrossTenants(llmFailoverLog, 'scheduled_sweep', lt(llmFailoverLog.createdAt, cutoff))),
  },
  {
    relation: 'llm_health_probes',
    connections: OPERATIONAL,
    retentionDays: 180,
    pressureFloorDays: 30,
    rationale: 'Vendor health history — the long window is the point; it is what makes a vendor trend readable.',
    purge: (db, cutoff) => boundedDelete(db, llmHealthProbes, lt(llmHealthProbes.createdAt, cutoff)),
  },
  {
    relation: 'api_error_log',
    connections: OPERATIONAL,
    retentionDays: 30,
    pressureFloorDays: 7,
    rationale:
      "The platform's OWN caught/unhandled exception stream (persistCaughtError). Its write rate rose "
      + 'sharply once every handled catch reported here, so it is one of the fastest-growing tables; 30d '
      + 'matches the superadmin Logs page, which never looks further back.',
    purge: (db, cutoff) => boundedDelete(db, apiErrorLog, lt(apiErrorLog.createdAt, cutoff)),
  },
];
