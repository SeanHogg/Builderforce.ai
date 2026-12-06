/**
 * Group `insights` — rollups, labels, drift and alert evaluation, digests.
 *
 * Chain: object-registry → metric-rollups → canvas-triggers (each reads what the one before wrote).
 * `cost-alerts` is an event (the run's cost settle runs it); `ai-brief` is lazy (a read of the
 * public brief advances it, and the email is a stage of the same machine).
 */
import type { OperationDef } from '../operationRegistry';
import { counted, described, NOTHING_TO_REPORT, tally } from '../operationResult';
import { projectRegistry } from '../../kernel/registryProjection';
import { METRIC_ROLLUPS } from '../../kernel/rollupRegistry';
import { runRollups } from '../../kernel/metricRollup';
import { FINANCE_ROLLUP_VERSION_KEY } from '../../finance/runwayCache';
import { bumpCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import { runTriggerSweep } from '../../canvas/runTriggerSweep';
import { runRunOutcomeLabelSweep } from '../../runOutcomes/runOutcomeLabelSweep';
import { runEvalDriftSweep } from '../../eval/runEvalDriftSweep';
import { runAlertSweep } from '../../alerts/runAlertSweep';
import { runCostAlertSweep } from '../../alerts/costAlertSweep';
import { runRunAnomalyNotifySweep } from '../../insights/runAnomalyNotify';
import { runDifficultyTraining } from '../../llm/difficultyTraining';
import { runStakeholderDigestSweep } from '../../stakeholderAlignment/StakeholderMapService';
import { runBacklogDispositionSweep } from '../../manager/backlogDispositionSweep';
import { runBriefManually } from '../../../buildDailyBrief';
import { HOUR_MS } from '../../../domain/shared/time';
import { BATCH_SIZES } from '../batchSizes';
import { competitorPriceReviewSummary } from '../comparePriceReview';

export const INSIGHTS_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'object-registry', group: 'insights', mode: 'manual',
    description:
      'Register the principal entities into the `objects` registry and write each '
      + "seat's daily item/event counts as metric_facts (PRD 20 §2, §7).",
    run: async ({ env }) => {
      const r = await projectRegistry(env);
      return counted({ registered: r.registered, facts: r.facts, skipped: r.skipped.length });
    },
  },
  {
    key: 'metric-rollups', group: 'insights', mode: 'manual', after: 'object-registry',
    // Runs AFTER `object-registry` and that ordering is load-bearing twice over: every seat's surface
    // reads `<domain>.items` beside these keys, and every ATTRIBUTED fact resolves its `object_id`
    // against the registry that operation just refreshed.
    description:
      'Compute the domain-specific series every seat charts — growth leads and conversions, '
      + 'delivery throughput, agent runs and spend, hiring, finance burn/MRR/runway, revenue, '
      + 'commerce, identity, people, platform, governance, investor, support, canvas and '
      + 'integrations — into metric_facts.',
    run: async ({ env, db }) => {
      const results = await runRollups(db, METRIC_ROLLUPS);
      // The CFO's runway report folds this token into its cache key, so a pass that rewrote
      // `finance.*` facts is what orphans yesterday's report.
      await bumpCacheVersion(env, FINANCE_ROLLUP_VERSION_KEY);
      const counts: Record<string, number> = {
        facts: results.reduce((sum, r) => sum + r.facts, 0),
        domains: results.filter((r) => r.facts > 0).length,
        skipped: results.reduce((sum, r) => sum + r.skipped.length, 0),
      };
      for (const [name, n] of results.flatMap((r) => Object.entries(r.extra))) counts[name] = (counts[name] ?? 0) + n;
      return counted(counts);
    },
  },
  {
    key: 'canvas-triggers', group: 'insights', mode: 'manual', after: 'metric-rollups',
    // AFTER `metric-rollups` deliberately: a `liveMetric` bound to `growth.leads` or
    // `finance.runway_months` is refreshed from the facts that pass writes, so evaluating first would
    // report a stale all-clear.
    description:
      'Evaluate every saved canvas `trigger` — numeric thresholds against a liveMetric, and '
      + 'deadlines (contract renewals, invoice/bill due dates, statutory obligations, policy '
      + 'reviews, offer expiries) — and log the state TRANSITIONS.',
    batchSize: BATCH_SIZES['canvas-triggers'],
    run: async ({ env, db, batchSize }) => {
      const r = await runTriggerSweep(env, db, { batchSize });
      return counted({ boards: r.boards, evaluated: r.evaluated, changed: r.changed, breached: r.breached, rearmed: r.resolved, unbound: r.unbound, skipped: r.skipped });
    },
  },
  {
    key: 'run-outcome-labels', group: 'insights', mode: 'manual',
    description: 'PRD 41 §D1: finalize censored run-outcome labels whose window ended, and label recent runs ci-red-after-merge / review-rejected from their pull requests.',
    batchSize: BATCH_SIZES['run-outcome-labels'],
    run: async ({ db, batchSize }) => tally(await runRunOutcomeLabelSweep(db, new Date(), { batchSize }), ['finalized', 'tenants', 'runs', 'labelled']),
  },
  {
    key: 'eval-drift', group: 'insights', mode: 'manual',
    description: 'Flag per-(action, model) quality regressions over persisted eval scores.',
    run: async ({ env, db }) => {
      await runEvalDriftSweep(env, db);
      return NOTHING_TO_REPORT;
    },
  },
  {
    key: 'alerts', group: 'insights', mode: 'manual',
    description: 'Evaluate every enabled threshold-alert rule and fire the ones that trip.',
    run: async ({ env, db }) => {
      await runAlertSweep(env, db);
      return NOTHING_TO_REPORT;
    },
  },
  {
    key: 'run-anomaly-alerts', group: 'insights', mode: 'manual',
    description: 'Notify each tenant of agent runs newly flagged by the run-anomalies lens.',
    run: async ({ env, db }) => tally(await runRunAnomalyNotifySweep(env, db), ['tenants', 'alerted']),
  },
  {
    key: 'difficulty-router-training', group: 'insights', mode: 'manual',
    description: 'Fit the D2 difficulty heads (per tenant + global) from cascade_outcomes and cache them in KV.',
    run: async ({ env, db }) => {
      const r = await runDifficultyTraining(env, db);
      return counted({ rows: r.rows, tenantHeads: r.tenantHeads, globalHead: r.globalHead ? 1 : 0, skipped: r.skipped });
    },
  },
  {
    key: 'compare-price-review', group: 'insights', mode: 'manual',
    // A read, not a sweep: `competitorPricing.json` ships in the frontend bundle, so the confirmation
    // is a PR that edits the row, and CI (`check-compare-vendor-facts`) fails an expired row. The
    // summary is the work list: each due row with its source link.
    description:
      'List the competitor price rows (competitorPricing.json) whose review date is within 7 days, with each '
      + "vendor's source link. Confirm a row unchanged by editing its observed and reviewBy in a PR; an expired row fails CI.",
    run: async () => described(competitorPriceReviewSummary(new Date())),
  },
  {
    key: 'stakeholder-digest', group: 'insights', mode: 'manual',
    description: 'Generate the stakeholder alignment digest for required approvers and informed parties.',
    run: async ({ db }) => tally(await runStakeholderDigestSweep(db), ['projects', 'distributed']),
  },
  {
    key: 'backlog-disposition', group: 'insights', mode: 'manual',
    batchSize: BATCH_SIZES['backlog-disposition'],
    description: "PRD 23 backlog pass, DRY-RUN only: refresh each workspace's keep/close/consolidate/quarantine proposals. Applying them is a superadmin action.",
    run: async ({ db, batchSize }) => tally(await runBacklogDispositionSweep(db, { batchSize }), ['tenants', 'considered', 'written', 'pending']),
  },

  // ── event / lazy ──────────────────────────────────────────────────────────────────────────
  {
    key: 'cost-alerts', group: 'insights', mode: 'event', triggeredBy: 'api/src/application/llm/usageLedger.ts', minIntervalMs: HOUR_MS,
    // The run's cost settle runs it. Cooldowns in `raiseSystemAlert` keep a repeat from re-notifying.
    description: 'Alert on a tenant daily-spend spike (>2x its 14-day median) or a run costing >3x its action-type p90.',
    run: async ({ env, db }) => tally(await runCostAlertSweep(env, db), ['tenants', 'spikes', 'outliers']),
  },
  {
    key: 'ai-brief', group: 'insights', mode: 'lazy', triggeredBy: 'api/src/application/aiBrief/lazyBriefTrigger.ts',
    // Advanced by READS of the public brief routes, in budgeted multi-stage runs behind a Postgres day
    // lease. This entry is the MANUAL path ("Run now"): the SAME budgeted runner behind the SAME lease.
    // The email is a stage of the same machine, so there is no separate email entry.
    description: "Daily AI Brief: run the budgeted stages (collect sources, assess, publish, email one batch of 10) of today's issue. Normally advanced by reads of the public brief; this is \"Run now\". Single-writer per UTC date (a Postgres lease), idempotent.",
    run: async ({ env, db }) => described(await runBriefManually(env, db)),
  },
];
