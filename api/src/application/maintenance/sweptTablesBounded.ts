/**
 * Retention entries for relations that grew UNBOUNDED, and for expired credentials that were
 * never purged — declared as data, spread into {@link SWEPT_TABLES}.
 *
 * WHY A SIBLING FILE. `sweptTables.ts` already carries the registry's contract and its long
 * rationales; ~45 more entries would turn it into the god file the repo rules forbid. These
 * entries use exactly the same `SweptTable` shape, so retention, the daily vacuum and the
 * storage-pressure sweep pick them up with no further wiring.
 *
 * Measured 2026-10-17: core at 504 MB against its Neon Free ceiling, `auth_tokens` 6,717 of 6,726 rows
 * expired and never purged, every `agent_run_principals` row expired.
 *
 * `reclaimable` is FALSE wherever the table is more than a best-effort diagnostic log
 * (credentials, delivery records, claims, analytics aggregates): the weekly `VACUUM FULL`
 * takes an ACCESS EXCLUSIVE lock, which is only acceptable for a feed whose writer may fail.
 *
 * Audit tables (execution_claims / execution_claim_evidence, agent_context_contributions,
 * agent_outbound_inspections, and agent_run_principals whose cascade hits agent_capability_grants)
 * used to be excluded because BEFORE DELETE triggers rejected every purge. 1238 / 0018 gate
 * DELETE on `SET LOCAL app.retention = 'on'` (UPDATE stays forbidden); the entries below
 * open that GUC in the same statement via set_config(..., true) so neon-http (no session)
 * still sees it. Window: 90 days, the SOC 2 evidence window of tool_audit_events.
 *
 * NOT HERE: `agent_host_sync_history` (declared in the Drizzle schema but no migration ever
 * created it, so there is nothing to sweep) and `replay_issue_representatives` (no time
 * column; it cascades from `replay_issues` / `replay_recordings`, which ARE swept).
 */
import { and, eq, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { alias, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { LEARNING_PRODUCER_KEY_PREFIXES } from '@builderforce/agent-tools';
import { acrossTenants, type TenantOwnedTable } from '../../infrastructure/database/tenantScope';
import { blankColumns, boundedDelete, type BlankedColumns } from './boundedPurge';
import type { SweptConnection, SweptTable } from './sweptTableTypes';
import {
  agentContextContributions,
  agentInferenceLogs,
  agentOutboundInspections,
  agentRunPrincipals,
  alertEvents,
  authTokens,
  authUserSessions,
  brainChatSteps,
  cascadeOutcomes,
  catalogAdoptionEvents,
  connectorCallLogs,
  deliveries,
  deviceAuthorizations,
  emailDeliveryFailures,
  emailOtpChallenges,
  evermindLearningCandidates,
  evermindLearningRuns,
  executionClaimEvidence,
  executionClaims,
  executionLimits,
  ideTrainingLogs,
  llmBatchJobs,
  llmSpecialistEvalCases,
  magicLinkTokens,
  marketingHeatmapPages,
  marketingSessionPrompts,
  marketingSessions,
  monitorEvents,
  newsletterEvents,
  operationRuns,
  outboundFetchLog,
  previewSessions,
  projectInsightEvents,
  replayReleases,
  replayVisitSummaries,
  resourceLeases,
  runCommitAttributions,
  runDeltaDimensions,
  runDeltaFindings,
  runDeltas,
  runFeatures,
  runModelOutcomes,
  runOutcomeLabels,
  telemetrySpans,
  tenantStorageUsage,
  usageSnapshots,
  webhookDeliveries,
} from '../../infrastructure/database/schema';

const CORE: readonly SweptConnection[] = ['primary'];
/** Logs, audit and telemetry: swept on the operational endpoint only (see `SweptTable.connections`). */
export const OPERATIONAL: readonly SweptConnection[] = ['transactional'];

/**
 * SOC 2 evidence window — same 90 days as `tool_audit_events` (sweptTables.ts). Claims
 * cite those events; trust-history and run-principal rows are the matching audit trail
 * for a run, so they share the window rather than inventing a third.
 */
export const AUDIT_RETENTION_DAYS = 90;

/** PRD 41 §D1 run-outcome training data: two years, the rolling-origin training window. */
export const RUN_OUTCOME_RETENTION_DAYS = 730;
/** PRD 41 §C14: run deltas, their dimensions and findings are kept 2 years. */
export const RUN_DELTA_RETENTION_DAYS = 730;

/** A learning candidate queued by a producer other than a text learn (MEM-08): its key is in a producer namespace. */
const producerKeyMatch = (): SQL =>
  sql`(${sql.join(LEARNING_PRODUCER_KEY_PREFIXES.map((prefix) => sql`${evermindLearningCandidates.factKey} like ${`${prefix}%`}`), sql` or `)})`;

/** Opens the 1238/0018 DELETE gate for the rest of this statement (SET LOCAL equivalent). */
const retentionGate = sql`set_config('app.retention', 'on', true) = 'on'`;

interface BoundedEntryBase<T extends PgTable> {
  relation: string;
  connections: readonly SweptConnection[];
  table: T;
  /** Extra conjunct narrowing which aged rows are safe to delete. */
  only?: (cutoff: Date) => SQL | undefined;
  /** Whole predicate, for entries that are not a plain age (sessions, execution limits). */
  expired?: (cutoff: Date) => SQL;
  /** The table, when it owns a `tenantId` — declares the sweep's cross-tenant reason. */
  tenanted?: TenantOwnedTable;
  days: number;
  floor?: number;
  reclaimable?: boolean;
  /**
   * BEFORE DELETE on this table rejects unless `app.retention = 'on'`. AND the gate
   * into the delete itself — neon-http has no session, so a prior `SET LOCAL` would
   * not apply to a later round-trip.
   */
  gated?: boolean;
  rationale: string;
}

/**
 * `column` is the column the window ages by; omit it when `expired` supplies the whole predicate. `blank` is column-level retention
 * ({@link SweptTable.redact}): these columns (the table's own property names) are nulled past `afterDays` and the row stays; an
 * entry that blanks declares `column`, since the redact ages its rows by the same column.
 */
type BoundedEntry<T extends PgTable> = BoundedEntryBase<T> & (
  | { column?: PgColumn; blank?: undefined }
  | { column: PgColumn; blank: { columns: BlankedColumns<T>; afterDays: number; rationale: string } }
);

function entry<T extends PgTable>(o: BoundedEntry<T>): SweptTable {
  return {
    relation: o.relation,
    connections: o.connections,
    retentionDays: o.days,
    ...(o.floor != null ? { pressureFloorDays: o.floor } : {}),
    ...(o.reclaimable === false ? { reclaimable: false } : {}),
    // Column-level retention, the registry's ONE redact (`blankColumns`): the row keeps its full window, these columns do not.
    ...(o.blank !== undefined ? { redact: { afterDays: o.blank.afterDays, rationale: o.blank.rationale, run: blankColumns(o.table, o.column, o.blank.columns, o.tenanted) } } : {}),
    rationale: o.rationale,
    purge: (db, cutoff) => {
      const aged = o.expired
        ? o.expired(cutoff)
        : and(lt(o.column!, cutoff), o.only?.(cutoff))!;
      const predicate = o.gated ? and(aged, retentionGate)! : aged;
      return boundedDelete(db, o.table, o.tenanted ? acrossTenants(o.tenanted, 'scheduled_sweep', predicate) : predicate);
    },
  };
}

/** Append-only telemetry and event feeds that had no window at all. */
export const BOUNDED_TELEMETRY_TABLES: readonly SweptTable[] = [
  // ── Immutable audit (DELETE only when SET LOCAL app.retention = 'on') ──
  // 90 days = tool_audit_events SOC 2 window. Claims cite those events (RESTRICT);
  // purging claims (CASCADE evidence) unblocks the trail. UPDATE stays forbidden.
  entry({ relation: 'execution_claims', connections: OPERATIONAL, table: executionClaims, tenanted: executionClaims, column: executionClaims.createdAt, days: AUDIT_RETENTION_DAYS, reclaimable: false, gated: true,
    rationale: 'SOC 2 execution claims. 90-day window matches tool_audit_events; evidence CASCADE. BEFORE DELETE honours app.retention=on.' }),
  entry({ relation: 'execution_claim_evidence', connections: OPERATIONAL, table: executionClaimEvidence, tenanted: executionClaimEvidence, column: executionClaimEvidence.createdAt, days: AUDIT_RETENTION_DAYS, reclaimable: false, gated: true,
    rationale: 'Citations from claims to tool_audit_events (ON DELETE RESTRICT). Same 90-day window; must drain before the trail can be purged.' }),
  entry({ relation: 'agent_context_contributions', connections: CORE, table: agentContextContributions, tenanted: agentContextContributions, column: agentContextContributions.createdAt, days: AUDIT_RETENTION_DAYS, reclaimable: false, gated: true,
    rationale: 'Per-run context-contribution trust history. 90-day audit window; DELETE gated on app.retention.' }),
  entry({ relation: 'agent_outbound_inspections', connections: CORE, table: agentOutboundInspections, tenanted: agentOutboundInspections, column: agentOutboundInspections.createdAt, days: AUDIT_RETENTION_DAYS, reclaimable: false, gated: true,
    rationale: 'Per-run outbound inspection trust history. 90-day audit window; DELETE gated on app.retention.' }),
  entry({ relation: 'agent_run_principals', connections: CORE, table: agentRunPrincipals, tenanted: agentRunPrincipals, column: agentRunPrincipals.createdAt, days: AUDIT_RETENTION_DAYS, reclaimable: false, gated: true,
    rationale: 'Per-run machine principals. 90-day window; capability grants CASCADE. Grants DELETE trigger honours app.retention so the cascade can fire.' }),
  entry({ relation: 'telemetry_spans', connections: CORE, table: telemetrySpans, tenanted: telemetrySpans, column: telemetrySpans.createdAt, days: 30, floor: 7,
    rationale: 'OTel workflow spans forwarded from agents; read while debugging a recent run.' }),
  entry({ relation: 'connector_call_logs', connections: CORE, table: connectorCallLogs, tenanted: connectorCallLogs, column: connectorCallLogs.createdAt, days: 90, floor: 14,
    rationale: 'Per-call connector log, read only while diagnosing a failing integration.' }),
  entry({ relation: 'outbound_fetch_log', connections: CORE, table: outboundFetchLog, tenanted: outboundFetchLog, column: outboundFetchLog.createdAt, days: 90, floor: 14,
    rationale: 'Outbound-fetch audit stream (SSRF / egress diagnostics); a quarter covers any investigation.' }),
  entry({ relation: 'agent_inference_logs', connections: CORE, table: agentInferenceLogs, column: agentInferenceLogs.createdAt, days: 90, floor: 14,
    rationale: 'Per-inference agent log; the cost figures live in llm_usage_log, which is rolled up separately.' }),
  entry({ relation: 'catalog_adoption_events', connections: CORE, table: catalogAdoptionEvents, tenanted: catalogAdoptionEvents, column: catalogAdoptionEvents.createdAt, days: 180, reclaimable: false,
    rationale: 'Marketplace adoption stream; half a year covers the trend charts.' }),
  entry({ relation: 'newsletter_events', connections: CORE, table: newsletterEvents, column: newsletterEvents.createdAt, days: 400, reclaimable: false,
    rationale: 'Open/click events; 400d keeps a full year-over-year comparison.' }),
  entry({ relation: 'email_delivery_failures', connections: CORE, table: emailDeliveryFailures, column: emailDeliveryFailures.createdAt, days: 90, reclaimable: false,
    rationale: 'Failed-send diagnostics; retries are decided on the delivery row, not on this log.' }),
  entry({ relation: 'webhook_deliveries', connections: CORE, table: webhookDeliveries, tenanted: webhookDeliveries, column: webhookDeliveries.createdAt, days: 90, reclaimable: false,
    only: () => isNull(webhookDeliveries.nextRetryAt),
    rationale: 'Webhook attempts. `next_retry_at IS NULL` is terminal (delivered or exhausted), so a row still awaiting a retry is never deleted.' }),
  entry({ relation: 'deliveries', connections: CORE, table: deliveries, tenanted: deliveries, column: deliveries.createdAt, days: 180, reclaimable: false,
    only: () => inArray(deliveries.status, ['sent', 'delivered', 'bounced', 'failed']),
    rationale: 'Outbound message ledger. Only settled statuses age out; queued / sending rows are work that has not happened yet.' }),
  entry({ relation: 'monitor_events', connections: CORE, table: monitorEvents, tenanted: monitorEvents, column: monitorEvents.createdAt, days: 90, reclaimable: false,
    rationale: 'Monitor check events; uptime history beyond a quarter is not charted.' }),
  entry({ relation: 'operation_runs', connections: OPERATIONAL, table: operationRuns, column: operationRuns.startedAt, days: 90, reclaimable: false,
    rationale: 'Operations page last-run record (zero-cost-platform §4); the page shows the newest run per operation, and 90 days covers the staleness warnings.' }),
  entry({ relation: 'tenant_storage_usage', connections: OPERATIONAL, table: tenantStorageUsage, tenanted: tenantStorageUsage, column: tenantStorageUsage.measuredAt, days: 90, reclaimable: false,
    rationale: 'Per-tenant storage measurements (zero-cost-platform §3.3); only the newest row per tenant is read, so 90 days keeps the history without letting the append-only table grow.' }),
  entry({ relation: 'alert_events', connections: CORE, table: alertEvents, tenanted: alertEvents, column: alertEvents.createdAt, days: 180, reclaimable: false,
    rationale: 'Fired-alert history; six months covers the incident review window.' }),
  entry({ relation: 'ide_training_logs', connections: CORE, table: ideTrainingLogs, column: ideTrainingLogs.createdAt, days: 90, floor: 14,
    rationale: 'IDE training-run log lines, read while a run is being watched.' }),
  // The anonymous-visitor window, same as activity_log's visitor predicate (VISITOR_RETENTION_DAYS).
  entry({ relation: 'marketing_sessions', connections: CORE, table: marketingSessions, column: marketingSessions.lastSeenAt, days: 90, reclaimable: false,
    rationale: 'Anonymous marketing sessions on the visitor window; a conversion is recorded on the user row, not here.' }),
  entry({ relation: 'marketing_session_prompts', connections: CORE, table: marketingSessionPrompts, column: marketingSessionPrompts.createdAt, days: 90, reclaimable: false,
    rationale: 'Guest prompts typed before signup, on the visitor window.' }),
  entry({ relation: 'marketing_heatmap_pages', connections: CORE, table: marketingHeatmapPages, tenanted: marketingHeatmapPages, column: marketingHeatmapPages.updatedAt, days: 90, reclaimable: false,
    rationale: 'Rebuilt per-page density aggregates (screenshots cascade); a page not recomputed for a quarter is not viewed.' }),
  entry({ relation: 'project_insight_events', connections: CORE, table: projectInsightEvents, tenanted: projectInsightEvents, column: projectInsightEvents.createdAt, days: 180, reclaimable: false,
    rationale: 'Project insight signal stream; six months covers the trend lines.' }),
  // One row per text-learn (1240). Candidates CASCADE from their run, so a run whose
  // candidate still awaits review is never aged out — a manager's queue is not telemetry.
  // A PRODUCER's run (an incident or execution-failure candidate, MEM-08) is never aged out
  // either: its candidate is the replay tombstone — a REJECTED lesson must not re-queue on a
  // replayed close after 90 days. Keyed on the candidate's key, so it holds before 1420 too.
  entry({ relation: 'evermind_learning_runs', connections: CORE, table: evermindLearningRuns, tenanted: evermindLearningRuns, column: evermindLearningRuns.createdAt, days: 90, reclaimable: false,
    only: () => sql`not exists (select 1 from ${evermindLearningCandidates} where ${evermindLearningCandidates.runId} = ${evermindLearningRuns.id} and (${evermindLearningCandidates.status} = 'pending' or ${producerKeyMatch()}))`,
    rationale: 'Evermind learning-pipeline run ledger (one row per text-learn). 90 days bounds the KR window; runs with a pending candidate are kept so the review queue never loses work, and incident / execution-failure runs are kept as replay tombstones.' }),
  // ── Run telemetry, dual-resident (writers on the operational endpoint, core residue) ──
  entry({ relation: 'usage_snapshots', connections: OPERATIONAL, table: usageSnapshots, tenanted: usageSnapshots, column: usageSnapshots.ts, days: 90, floor: 14,
    rationale: 'Host usage gauges and per-run token snapshots; billing reads llm_usage_log.' }),
  entry({ relation: 'run_model_outcomes', connections: OPERATIONAL, table: runModelOutcomes, tenanted: runModelOutcomes, column: runModelOutcomes.createdAt, days: 400, reclaimable: false,
    blank: { columns: { trace: runModelOutcomes.trace, efficiency: runModelOutcomes.efficiency }, afterDays: 30,
      rationale: 'The run\'s own span trace and efficiency report (1427 / 0041), the widest columns on the row: read when reviewing recent runs, never by the router, whose signal is the narrow outcome columns.' },
    rationale: 'Learned-routing outcome rows; 400d keeps the full-year signal the router weighs.' }),
  entry({ relation: 'brain_chat_steps', connections: OPERATIONAL, table: brainChatSteps, tenanted: brainChatSteps, column: brainChatSteps.createdAt, days: 30, floor: 14,
    rationale: 'A Brain run\'s tool/LLM/memory steps (written at every tool call — 148 MB when they sat in core\'s transcript). The timeline, diagnostics and prior-research readers use the recent runs; the conversation itself stays in brain_chat_messages.' }),
  entry({ relation: 'replay_visit_summaries', connections: OPERATIONAL, table: replayVisitSummaries, column: replayVisitSummaries.generatedAt, days: 400, reclaimable: false,
    rationale: 'AI summaries of recordings; the recordings themselves go at 90d, this is the 13-month Insights window.' }),
  entry({ relation: 'replay_releases', connections: OPERATIONAL, table: replayReleases, tenanted: replayReleases, column: replayReleases.lastSeenAt, days: 400, reclaimable: false,
    rationale: 'Insights release markers not seen for 13 months — their daily rows are gone.' }),
  // ── LLM cost optimisation (1254 / 1255+0020 / 1257) — autovacuum restated in 1258 / 0021 ──
  entry({ relation: 'cascade_outcomes', connections: CORE, table: cascadeOutcomes, tenanted: cascadeOutcomes, column: cascadeOutcomes.createdAt, days: 90, floor: 30,
    rationale: 'Append-only D1 verifier-cascade outcomes — the training rows of the D2 head. The daily training sweep and the D1 weak-pass-rate prior both read the last 30 days (DIFFICULTY_TRAINING_DAYS), so the floor sits on that window; a quarter keeps a trend readable.' }),
  entry({ relation: 'llm_batch_jobs', connections: OPERATIONAL, table: llmBatchJobs, tenanted: llmBatchJobs, column: llmBatchJobs.createdAt, days: 30, floor: 7, reclaimable: false,
    only: () => inArray(llmBatchJobs.status, ['completed', 'failed']),
    rationale: 'The D6 deferred-call queue. Only SETTLED jobs age out — an open job is work that has not happened yet. A settled row has already had its request cleared and its usage metered into llm_usage_log, so past a month it is provenance nobody opens. Not reclaimable: the tick claims rows from it.' }),
  entry({ relation: 'llm_specialist_eval_cases', connections: CORE, table: llmSpecialistEvalCases, tenanted: llmSpecialistEvalCases, column: llmSpecialistEvalCases.capturedAt, days: 180, floor: 90, reclaimable: false,
    rationale: 'The E2 specialist eval catalogue (captured job inputs + the frontier reference output). Capped per job by the registry; ageing a case out after six months lets fresh inputs be captured, so the eval set tracks what the job sees today instead of freezing on its first weeks.' }),
];

/**
 * Run deltas (PRD 41 §C14, 1344 — autovacuum stated there): DOMAIN records, not telemetry, so their own
 * list. 2 years. Children CASCADE from `run_deltas`; their entries age the same rows out (by the parent's
 * age) and register them for the vacuum.
 */
const agedRunDelta = (child: typeof runDeltaDimensions.runDeltaId | typeof runDeltaFindings.runDeltaId, cutoff: Date): SQL =>
  sql`${child} in (select ${runDeltas.id} from ${runDeltas} where ${runDeltas.createdAt} < ${cutoff.toISOString()}::timestamptz)`;

export const RUN_DELTA_TABLES: readonly SweptTable[] = [
  entry({ relation: 'run_deltas', connections: CORE, table: runDeltas, tenanted: runDeltas, column: runDeltas.createdAt, days: RUN_DELTA_RETENTION_DAYS, reclaimable: false,
    rationale: 'What each agent run changed, per repository (headline, blast radius, digest). The history card and Part D trends read two years of runs; the evidence blob in R2 expires on the same 730 days (infra/uploads/lifecycle.json).' }),
  entry({ relation: 'run_delta_dimensions', connections: CORE, table: runDeltaDimensions, tenanted: runDeltaDimensions, days: RUN_DELTA_RETENTION_DAYS, reclaimable: false,
    expired: (cutoff) => agedRunDelta(runDeltaDimensions.runDeltaId, cutoff),
    rationale: 'Per-dimension verdicts of a run delta; aged with their delta (2 years).' }),
  entry({ relation: 'run_delta_findings', connections: CORE, table: runDeltaFindings, tenanted: runDeltaFindings, days: RUN_DELTA_RETENTION_DAYS, reclaimable: false,
    expired: (cutoff) => agedRunDelta(runDeltaFindings.runDeltaId, cutoff),
    rationale: 'Findings of a run delta with their card embeddings (similar findings, past fixes); aged with their delta (2 years).' }),
];

/**
 * Run outcomes (PRD 41 §D1, 1342 / 0032 — autovacuum stated in 0032): TRAINING records, not telemetry, so
 * their own list. Not compressible (no floor) and never rewritten.
 */
export const RUN_OUTCOME_TABLES: readonly SweptTable[] = [
  entry({ relation: 'run_features', connections: OPERATIONAL, table: runFeatures, tenanted: runFeatures, column: runFeatures.finalizedAt, days: RUN_OUTCOME_RETENTION_DAYS, reclaimable: false,
    rationale: 'Frozen per-run feature vectors. Rolling-origin training and backtests need two years of runs, so 730 days by run end.' }),
  entry({ relation: 'run_commit_attributions', connections: OPERATIONAL, table: runCommitAttributions, tenanted: runCommitAttributions, column: runCommitAttributions.committedAt, days: RUN_OUTCOME_RETENTION_DAYS, reclaimable: false,
    rationale: 'Per-run commit attribution — what SZZ blame maps back to a run. Kept as long as the features it labels (730 days).' }),
  entry({ relation: 'run_outcome_labels', connections: OPERATIONAL, table: runOutcomeLabels, tenanted: runOutcomeLabels, column: runOutcomeLabels.computedAt, days: RUN_OUTCOME_RETENTION_DAYS, reclaimable: false,
    rationale: 'Run outcome labels (reverted, follow-up fix, CI red, review rejected). Same two-year rolling-origin window as the features they label.' }),
];

/** Credentials and leases past their own expiry. Window = expiry + a 7-day grace. */
const EXPIRED_GRACE_DAYS = 7;
const SUPERSEDED_GRACE_DAYS = 1;
const DAY_MS = 86_400_000;
const currentWebTokenAlias = 'current_web_token';
const currentWebToken = alias(authTokens, currentWebTokenAlias);

function expiredAuthTokens(cutoff: Date): SQL {
  const now = new Date(cutoff.getTime() + EXPIRED_GRACE_DAYS * DAY_MS).toISOString();
  const supersededCutoff = new Date(cutoff.getTime() + (EXPIRED_GRACE_DAYS - SUPERSEDED_GRACE_DAYS) * DAY_MS);
  // Keep the ordinary grace while a session can still renew. Session-less rows
  // use it too, since their successor is the only handle renewal can revoke.
  return or(
    lt(authTokens.expiresAt, cutoff),
    and(
      lt(authTokens.expiresAt, supersededCutoff),
      lt(authTokens.revokedAt, supersededCutoff),
      isNotNull(authTokens.supersededBy),
      isNotNull(authTokens.sessionId),
      sql`not exists (
        select 1 from ${authUserSessions}
        join ${authTokens} as ${sql.identifier(currentWebTokenAlias)}
          on ${currentWebToken.sessionId} = ${authUserSessions.id}
          and ${currentWebToken.userId} = ${authUserSessions.userId}
        where ${authUserSessions.id} = ${authTokens.sessionId}
          and ${authUserSessions.userId} = ${authTokens.userId}
          and ${authUserSessions.isActive}
          and ${authUserSessions.revokedAt} is null
          and ${currentWebToken.tokenType} = 'web'
          and ${currentWebToken.revokedAt} is null
          and ${currentWebToken.expiresAt} > ${now}::timestamp
      )`,
    ),
  )!;
}

export const EXPIRED_CREDENTIAL_TABLES: readonly SweptTable[] = [
  entry({ relation: 'auth_tokens', connections: CORE, table: authTokens, tenanted: authTokens, expired: expiredAuthTokens, days: EXPIRED_GRACE_DAYS, reclaimable: false,
    rationale: 'JWT jti ledger. Superseded rows for sessions that can no longer renew get a one-day grace. Other rows keep the seven-day grace.' }),
  entry({ relation: 'auth_user_sessions', connections: CORE, table: authUserSessions, days: 90, reclaimable: false,
    expired: (cutoff) => or(
      and(isNotNull(authUserSessions.revokedAt), lt(authUserSessions.revokedAt, cutoff)),
      and(eq(authUserSessions.isActive, false), lt(authUserSessions.lastSeenAt, cutoff)),
    )!,
    rationale: 'Sessions revoked or deactivated more than 90 days ago (the device list never shows them). Tokens reference a session ON DELETE SET NULL.' }),
  entry({ relation: 'magic_link_tokens', connections: CORE, table: magicLinkTokens, column: magicLinkTokens.expiresAt, days: EXPIRED_GRACE_DAYS, reclaimable: false,
    rationale: 'Single-use sign-in links, long dead a week after expiry.' }),
  entry({ relation: 'email_otp_challenges', connections: CORE, table: emailOtpChallenges, column: emailOtpChallenges.expiresAt, days: EXPIRED_GRACE_DAYS, reclaimable: false,
    rationale: 'One-time codes, long dead a week after expiry.' }),
  entry({ relation: 'device_authorizations', connections: CORE, table: deviceAuthorizations, tenanted: deviceAuthorizations, column: deviceAuthorizations.expiresAt, days: EXPIRED_GRACE_DAYS, reclaimable: false,
    rationale: 'Device-code grants (CLI / VS Code sign-in); the issued key is encrypted on the row, so leaving expired ones is also a hygiene gap.' }),
  // execution_limits has no expiry of its own and is keyed by execution, not principal: a row
  // is dead once its run has no live principal. Order-independent — it tests the principal's
  // expiry, not its existence — so it still works now that principals themselves are swept.
  entry({ relation: 'execution_limits', connections: CORE, table: executionLimits, tenanted: executionLimits, days: EXPIRED_GRACE_DAYS + 30, reclaimable: false,
    expired: (cutoff) => and(
      lt(executionLimits.createdAt, cutoff),
      sql`not exists (select 1 from ${agentRunPrincipals} where ${agentRunPrincipals.executionId} = ${executionLimits.executionId} and ${agentRunPrincipals.expiresAt} >= ${cutoff.toISOString()}::timestamp)`,
    )!,
    rationale: 'Per-run spend/step caps older than 37 days whose run has no unexpired principal.' }),
  entry({ relation: 'preview_sessions', connections: CORE, table: previewSessions, tenanted: previewSessions, column: previewSessions.lastSeenAt, days: 30, reclaimable: false,
    rationale: 'Dev-server preview ingress rows; one not served a request in 30 days is not live whatever its status says (idle eviction reads last_seen_at).' }),
  entry({ relation: 'resource_leases', connections: CORE, table: resourceLeases, tenanted: resourceLeases, column: resourceLeases.expiresAt, days: EXPIRED_GRACE_DAYS, reclaimable: false,
    rationale: 'Coordination leases past expiry cannot block a claim; a week-old one is only residue.' }),
];
