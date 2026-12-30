/**
 * Group `maintenance` — retention, vacuum, storage pressure, reapers and the replay rollups that
 * must run after retention.
 *
 * Chains (an `after` never crosses a group, so the replay chain lives beside `retention`):
 *   • retention → db-vacuum → db-pressure
 *   • retention → replay-rollup → proof-verdicts → replay-prescriptions
 *
 * The lazy entries are done by the read or the next write that needs them; the Operations page
 * runs them on demand too. `triggeredBy` names the file that calls each one.
 */
import type { Env } from '../../../env';
import type { OperationDef } from '../operationRegistry';
import { counted, described, NOTHING_TO_REPORT, tally } from '../operationResult';
import { DAY_MS, HOUR_MS, MINUTE_MS } from '../../../domain/shared/time';
import { runRetentionPurge } from '../../maintenance/retentionPurge';
import { runBloatReclaim, runTableVacuum } from '../../maintenance/tableMaintenance';
import { runTenantStorageUsage } from '../../storage/tenantStorageUsageOperation';
import { describeStoragePressure, runStoragePressureSweep } from '../../maintenance/storagePressure';
import { sweepKnowledgeStorage } from '../../knowledge/knowledgeSweep';
import { sweepAllUnrecalledFactDecay } from '../../llm/projectFactsDecay';
import { runMemoryEmbeddingBackfill } from '../../memory/memoryEmbeddingBackfill';
import { demoAccountsEnabled, reseedDemoTenants } from '../../demo/demoSeedService';
import { lastRunFor } from '../operationRunsRepository';
import { runGovernanceAuditor } from '../../governance/governanceAuditor';
import { runReplayRollup } from '../../replay/replayRollup';
import { runProofVerdictSweep } from '../../realization/proofVerdictSweep';
import { runPrescriptionSweep } from '../../replay/prescriptionSweep';
import { purgeExpiredPasskeyChallenges } from '../../auth/PasskeyService';
import { reapStaleExecutions } from '../../runtime/staleExecutionReaper';
import { runCeremonyReaper } from '../../ceremony/runDueCeremonies';
import { drainExecutionLifecycleOutbox } from '../../runtime/executionLifecycleOutbox';
import { runApprovalExpirySweep } from '../../approvals/runApprovalExpirySweep';
import { flushHitCounters } from '../../counters/hitCounters';
import { reapStaleStageSandboxRuns } from '../../marketplace/stageSandboxRuns';
import { sweepIdlePreviews } from '../../runtime/previewSessions';

/** Retention is the one maintenance job whose silence is a storage problem within two days. */
const RETENTION_STALE_AFTER_MS = 2 * DAY_MS;
/** The automatic demo clean stands down when a manual one ran this recently. */
const DEMO_MANUAL_CLEAN_GRACE_MS = 2 * DAY_MS;

/** The embedding backfill's result as the summary its two stores report. */
function backfillSummary(r: Awaited<ReturnType<typeof runMemoryEmbeddingBackfill>>) {
  return r.skipped ? NOTHING_TO_REPORT : counted({ memories: r.memories, facts: r.projectFacts });
}

export const MAINTENANCE_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'retention', group: 'maintenance', mode: 'manual', staleAfterMs: RETENTION_STALE_AFTER_MS,
    description: 'Purge the unbounded diagnostic/telemetry log tables past their retention window.',
    run: async ({ env, db, params }) => {
      await runRetentionPurge(env, Date.now(), db, params?.pressure === undefined ? undefined : { pressure: params.pressure });
      return NOTHING_TO_REPORT;
    },
  },
  {
    key: 'db-vacuum', group: 'maintenance', mode: 'manual', after: 'retention',
    // Chained AFTER `retention` and that ordering is load-bearing: a vacuum run before the purge has
    // nothing to reclaim and leaves the freed pages untracked. It still runs when the purge failed:
    // vacuuming whatever a partial purge freed beats leaving it untracked.
    description: 'VACUUM (ANALYZE) every retention-swept log table so the pages the purge freed are reused instead of the relation extending.',
    run: async ({ env }) => {
      const r = await runTableVacuum(env);
      return counted({ vacuumed: r.vacuumed.length, failed: r.failed.length });
    },
  },
  {
    key: 'db-pressure', group: 'maintenance', mode: 'manual', after: 'db-vacuum',
    // LAST of the three: it measures what `retention` + `db-vacuum` just left behind, so it escalates
    // only when the steady-state policy has demonstrably failed to keep the endpoint under its ceiling.
    description: 'Measure each Neon endpoint against its plan ceiling; past 80% re-purge at compressed windows and reclaim immediately instead of waiting for the weekly rewrite.',
    run: async ({ env, runOperation }) => described(describeStoragePressure(await runStoragePressureSweep(env, runOperation))),
  },
  {
    key: 'db-reclaim', group: 'maintenance', mode: 'manual',
    // The one operation that actually SHRINKS a relation. It takes an ACCESS EXCLUSIVE lock, so it is
    // bounded hard: one relation per run, worst absolute bloat first, only from SWEPT_TABLES.
    description: 'Rewrite the worst-bloated log table with VACUUM (FULL, ANALYZE) when it is past both the size and bloat-ratio thresholds.',
    run: async ({ env }) => {
      const r = await runBloatReclaim(env);
      const freed = r.reclaimed.reduce((sum, x) => sum + Math.max(0, x.beforeBytes - x.afterBytes), 0);
      return {
        summary: r.reclaimed.length === 0 && r.failed.length === 0 ? null : `reclaimed=${r.reclaimed.map((x) => x.relation).join(',') || 'none'}`,
        counts: { eligible: r.eligible.length, freedMb: Math.round(freed / 1_048_576), failed: r.failed.length },
      };
    },
  },
  {
    key: 'tenant-storage-usage', group: 'maintenance', mode: 'manual',
    // Measures every tenant's stored data and appends it; the cap guard enforces against the newest
    // measurement and the owners who crossed 80% / 100% are mailed. Resumable: a run that stops at its
    // budget reports `pending` and an operator runs it again.
    description: "Measure each workspace's stored data against its plan allowance, record it, and mail owners who cross 80% and 100%.",
    run: async ({ env, db }) => runTenantStorageUsage({ env, db }),
  },
  {
    key: 'knowledge-storage', group: 'maintenance', mode: 'manual',
    description: 'Sweep pack sync storage: orphan extracted bundles past a day with no index row, and expired staged parts.',
    run: async ({ env, db }) => {
      const swept = await sweepKnowledgeStorage(env, db);
      return counted({ bundlesRemoved: swept.bundlesRemoved, indexRowsRemoved: swept.indexRowsRemoved, projects: swept.projects });
    },
  },
  {
    key: 'project-fact-decay', group: 'maintenance', mode: 'manual',
    description: 'Expire project facts recall has not returned, so a belief nothing reads stops being served (ticket 5301).',
    run: async ({ env, db }) => counted({ expired: await sweepAllUnrecalledFactDecay(env, db) }),
  },
  {
    key: 'memory-embedding-backfill', group: 'maintenance', mode: 'manual',
    // Absorbs the old hourly `memory-embedding-catchup`: with no clock, one run drains the stale rows
    // a slice at a time and an operator re-runs it until it reports nothing.
    description: 'Vectorise memories written before semantic recall existed, whose embed failed at write time, or that carry a stale embedding fingerprint.',
    run: async ({ env, db }) => backfillSummary(await runMemoryEmbeddingBackfill(env, db)),
  },
  {
    // A superadmin's purge + reseed from the Operations page — no cooldown, run as often as needed.
    key: 'demo-reseed', group: 'maintenance', mode: 'manual',
    description: 'Wipe and reseed the demo workspaces now.',
    available: (env: Env) => demoAccountsEnabled(env),
    run: async ({ env, db }) => counted({ personas: (await reseedDemoTenants(env, db)).personas.length }),
  },
  {
    // The automatic clean. There is no clock, so a demo sign-in triggers it and
    // `minIntervalMs` makes that at most once a week; it stands down when a manual
    // `demo-reseed` already cleaned within the last two days.
    key: 'demo-reseed-weekly', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/presentation/routes/demoRoutes.ts',
    minIntervalMs: 7 * DAY_MS, staleAfterMs: 8 * DAY_MS,
    description: 'Weekly automatic wipe + reseed of the demo workspaces, skipped within 2 days of a manual clean.',
    available: (env: Env) => demoAccountsEnabled(env),
    run: async ({ env, db }) => {
      const manual = await lastRunFor(db, 'demo-reseed');
      if (manual?.ok === true && Date.now() - Date.parse(manual.startedAt) < DEMO_MANUAL_CLEAN_GRACE_MS) {
        return described(`skipped: cleaned manually at ${manual.startedAt}`);
      }
      return counted({ personas: (await reseedDemoTenants(env, db)).personas.length });
    },
  },
  {
    key: 'governance-auditor', group: 'maintenance', mode: 'manual',
    description: 'Flag merged PRs lacking a completed security scan or review, and SOC 2 controls with no evidence in 90 days, for the SOC 2 page.',
    run: async ({ env, db }) => {
      const r = await runGovernanceAuditor(db, new Date(), env.UPLOADS);
      return counted({
        opened: r.opened.merged_pr_unscanned + r.opened.merged_pr_unreviewed + r.opened.control_no_evidence,
        resolved: r.resolved,
        exportsPurged: r.exportsPurged,
      });
    },
  },
  {
    key: 'replay-rollup', group: 'maintenance', mode: 'manual', after: 'retention',
    // AFTER `retention`: representatives must point at recordings the per-site window keeps.
    description: 'Insights: pick up to three representative recordings per open issue and flag issues that regressed after a release.',
    run: async ({ env, db }) => tally(await runReplayRollup(env, db), ['sites', 'issues', 'representatives', 'regressed']),
  },
  {
    key: 'proof-verdicts', group: 'maintenance', mode: 'manual', after: 'replay-rollup',
    // AFTER `replay-rollup`: a proof graded "missed" cites the freshest recordings.
    description: 'Method link: grade every live, measured proof whose window has closed by what its visitors did (PRD 33 §5.3.2).',
    run: async ({ env, db }) => tally(await runProofVerdictSweep(env, db), ['checked', 'graded', 'failed']),
  },
  {
    key: 'replay-prescriptions', group: 'maintenance', mode: 'manual', after: 'proof-verdicts',
    // The rules read the representatives, the regressions and the proof grades the two above just wrote.
    description: 'Insights: run the prescription rules per site, draft the top fixes (shared AI budget), and measure the fixes people applied.',
    run: async ({ env, db }) => tally(await runPrescriptionSweep(env, db), ['sites', 'created', 'refreshed', 'prescribed', 'verified', 'notReached']),
  },

  // ── lazy: the read or next write does it ──────────────────────────────────────────────────
  {
    key: 'passkey-challenges', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/auth/PasskeyService.ts', minIntervalMs: HOUR_MS,
    // The insert of the next challenge deletes the expired rows. Consumed rows are deliberately not
    // swept: a burst of consumed-then-failed challenges is evidence.
    description: 'Drop expired WebAuthn challenges so the sign-in path reads a small table.',
    run: async ({ db }) => counted({ removed: await purgeExpiredPasskeyChallenges(db) }),
  },
  {
    key: 'exec-reaper', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/runtime/dispatchCloudRun.ts', minIntervalMs: 5 * MINUTE_MS,
    description: 'Fail executions stranded in running/pending by a crashed host or dropped dispatch (on execution read and before dispatch).',
    run: async ({ env, db }) => {
      await reapStaleExecutions(env, Date.now(), db);
      return NOTHING_TO_REPORT;
    },
  },
  {
    key: 'ceremonies-reap', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/presentation/routes/ceremonyRoutes.ts', minIntervalMs: 5 * MINUTE_MS,
    description: 'Close ceremony sessions nobody closed — one live session per board+kind blocks the next (when the next session opens).',
    run: async ({ env, db }) => tally(await runCeremonyReaper(env, db), ['due', 'completed', 'abandoned', 'errors']),
  },
  {
    key: 'execution-lifecycle-outbox', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/operations/activityOperationHooks.ts', minIntervalMs: MINUTE_MS,
    // The outbox drains on save, and on activity-log read for rows a direct SQL writer left behind.
    description: 'Project durable execution lifecycle events (submitted/running/completed/failed) into the tenant activity log.',
    run: async ({ env, db }) => tally(await drainExecutionLifecycleOutbox(env, db, { limit: 500 }), ['claimed', 'projected', 'retried', 'dead']),
  },
  {
    key: 'approval-expiry', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/approval/approvalQueue.ts', minIntervalMs: 10 * MINUTE_MS,
    description: 'Expire pending approvals past their deadline and escalate (status is computed on read).',
    run: async ({ env, db }) => {
      const r = await runApprovalExpirySweep(env, db);
      return counted({ escalated: r.escalated, tenants: r.tenants });
    },
  },
  {
    key: 'hit-counters', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/counters/hitCounters.ts', minIntervalMs: 5 * MINUTE_MS,
    description: 'Apply buffered skill-download, agent-package, enrichment-hit and landing view/conversion counters to Postgres in one statement per kind (flushed when the dashboards that show them are read).',
    run: async ({ env, db }) => counted({ applied: await flushHitCounters(env, db) }),
  },
  {
    key: 'stage-sandbox-reap', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/marketplace/stageSandboxRuns.ts', minIntervalMs: 5 * MINUTE_MS,
    description: 'Retire stage-sandbox runs left `running` past their heartbeat so their capacity is released (on the next dispatch; the container sleepAfter is the backstop).',
    run: async ({ db }) => counted({ reaped: await reapStaleStageSandboxRuns(db) }),
  },
  {
    key: 'preview-eviction', group: 'maintenance', mode: 'lazy', triggeredBy: 'api/src/application/runtime/previewSessions.ts', minIntervalMs: 5 * MINUTE_MS,
    description: 'Stop container instances held open by a live preview nobody is watching (on the next dispatch and preview read).',
    run: async ({ env, db }) => counted({ evicted: (await sweepIdlePreviews(env, db)).evicted }),
  },
];
