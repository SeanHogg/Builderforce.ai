/**
 * Group `integrations` — everything that keeps a connected account, repository or domain current.
 *
 * The repo + pull-request delivery operations are `event`: the GitHub webhook runs them.
 * ONE PAUSE SWITCH: 'pr-merge' and 'pr-conduct' both honour the 'pr-ticket-reconciler' operator
 * control, so "PR management is paused" is one control, not three.
 */
import type { OperationDef } from '../operationRegistry';
import { counted, described, NOTHING_TO_REPORT, tally } from '../operationResult';
import { cronSweepEnabled } from '../../runtime/cronControls';
import { runOtelAuditSweep } from '../../observability/otelAuditSweep';
import { runLedgerSyncSweep } from '../../finance/ledgerSync';
import { runAdInsightsSweep } from '../../advertising/adInsightsSync';
import { describeSourcingSweep, runSourcingSweep } from '../../sourcing/runSourcingSweep';
import { describeApplicantImportSweep, runApplicantImportSweep } from '../../hiring/importBoardApplicants';
import { runHostedListingSweep } from '../../marketplace/creationListings.hostedSweep';
import { runAgentWorkflowRefreshSweep } from '../../runtime/agentWorkflowRefresh';
import { runVendorHealthCron } from '../../llm/vendorHealthCron';
import { runByoCredentialHealthCron } from '../../llm/byoCredentialHealthCron';
import { runWeeklyPageCaptures } from '../../replay/pageCapture';
import { runPrReconciliationSweep } from '../../reconciliation/runPrReconciliationSweep';
import { runRepoDeliverySweep } from '../../repos/repoDeliverySweep';
import { runGithubActionsReconcile } from '../../../buildGithubActionsReconcile';
import { sweepOrphanedDraftPullRequests } from '../../repos/sweepOrphanedDraftPrs';
import { runPrMergeSweep } from '../../repos/prMergeSweep';
import { runPrConductSweep } from '../../repos/prConductSweep';
import { runRepoActivitySweep } from '../../contributors/runRepoActivitySweep';
import { runBoardSyncSweep } from '../../boardsync/runBoardSyncSweep';
import { runCustomDomainSweep } from '../../ide/customDomain';
import { runSsoDomainSweep } from '../../auth/enterpriseSso';
import { runPublisherDomainSweep } from '../../developer/domainVerification';
import { runMailboxPushSweep } from '../../mailbox/mailboxWatch';
import { MINUTE_MS } from '../../../domain/shared/time';
import { BATCH_SIZES } from '../batchSizes';

const GITHUB_WEBHOOK = 'api/src/presentation/routes/githubWebhookRoutes.ts';
/** A burst of webhooks or audit writes runs an event operation once per window. */
const EVENT_MIN_INTERVAL_MS = 5 * MINUTE_MS;

export const INTEGRATIONS_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'ledger-sync', group: 'integrations', mode: 'manual',
    // `metric-rollups` reads the rows this writes, and the two are independent: a book synced after a
    // rollup is picked up by the next one, so a figure is at worst one cycle behind.
    description:
      'Pull transactions and account balances from every connected set of books — QuickBooks, '
      + 'Xero, NetSuite, a Plaid bank feed, Stripe revenue — into the `ledger_entries` rows and '
      + '`ledger_accounts` balances that `financeRollup` reads.',
    run: async ({ env, db }) => tally(await runLedgerSyncSweep(env, db), ['tenants', 'connections', 'written', 'removed', 'failed']),
  },
  {
    key: 'ad-insights', group: 'integrations', mode: 'manual',
    description: 'Pull campaigns and daily spend/result delivery from every connected ad network.',
    run: async ({ env, db }) => {
      const r = await runAdInsightsSweep(env, db);
      return counted({ tenants: r.tenants, accounts: r.accounts, days: r.daysWritten, failed: r.failed });
    },
  },
  {
    key: 'job-sourcing-sync', group: 'integrations', mode: 'manual',
    // Sequential, not a parallel fan-out: the URLs are operator-supplied and unbounded in number. Each
    // source's failure is recorded against its own connection, so one dead feed never stops the rest.
    description: 'Fetch every connected job board feed and upsert the listings it returned, recording per-source counters and failures on the connection.',
    run: async ({ env, db }) => described(describeSourcingSweep(await runSourcingSweep(db, env))),
  },
  {
    key: 'job-board-applicant-import', group: 'integrations', mode: 'manual',
    description: 'Import the applicants each job board holds for open postings into the ATS — bounded, rotating, idempotent.',
    batchSize: BATCH_SIZES['job-board-applicant-import'],
    run: async ({ env, db, batchSize }) => described(describeApplicantImportSweep(await runApplicantImportSweep(db, env, undefined, { batchSize }))),
  },
  {
    key: 'hosted-listings', group: 'integrations', mode: 'manual',
    // Abandonment is defined in DAYS (14 of grace, 30 more of read-only), so one observation a day is
    // enough to place the first dark day correctly.
    description: "Ask every published hosted listing's address whether it is still serving, so a subscriber's grace → read-only → released clock starts when the app goes dark.",
    run: async ({ env, db }) => tally(await runHostedListingSweep(db, env), ['probed', 'dark', 'suspended']),
  },
  {
    key: 'gh-agent-workflow-refresh', group: 'integrations', mode: 'manual',
    description: 'Re-commit the current agent workflow to enabled repos still carrying an older revision, so their runs carry an execution id the reconcile operation can attribute.',
    run: async ({ env, db }) => tally(await runAgentWorkflowRefreshSweep(env, Date.now(), db), ['checked', 'refreshed', 'skipped', 'deferred', 'dropped']),
  },
  {
    key: 'llm-health', group: 'integrations', mode: 'manual',
    description: 'Probe every LLM vendor and email operators on a change in status.',
    run: async ({ env }) => {
      const r = await runVendorHealthCron(env);
      return counted({ changes: r.changes.length, emailed: r.emailed });
    },
  },
  {
    key: 'byo-health', group: 'integrations', mode: 'manual',
    description: "Probe each tenant's connected model providers on their own credential; email admins on breakage.",
    batchSize: BATCH_SIZES['byo-health'],
    run: async ({ env, db, batchSize }) => tally(await runByoCredentialHealthCron(env, db, { batchSize }), ['newlyBroken', 'recovered', 'emailed']),
  },
  {
    key: 'replay-page-captures', group: 'integrations', mode: 'manual',
    // A new release captures its key pages when ingest first sees it; this is the weekly floor for sites
    // that did not ship (PRD 33 §5.2). Jobs go to THE runner.
    description: 'Insights page review: queue the weekly capture of the key pages of every active site (desktop + phone) on the QA runner.',
    run: async ({ env, db }) => tally(await runWeeklyPageCaptures(env, db), ['sites', 'queued', 'unavailable']),
  },

  // ── event: the GitHub / provider webhook runs them ────────────────────────────────────────
  {
    key: 'otel-audit-export', group: 'integrations', mode: 'event', triggeredBy: 'api/src/application/operations/activityOperationHooks.ts', minIntervalMs: EVENT_MIN_INTERVAL_MS,
    description:
      "Send each workspace's security and audit events (sign-ins, role and membership changes, API keys, exports, integrations, approvals, agent tool calls) to its audit-enabled OTel collectors as OTLP logs (PRD 39 §4a); batched at audit write.",
    run: async ({ env, db }) => tally(await runOtelAuditSweep(env, db), ['tenants', 'sent', 'failed']),
  },
  {
    key: 'pr-ticket-reconciler', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS,
    batchSize: BATCH_SIZES['pr-ticket-reconciler'],
    description: 'Continuously reconcile open GitHub PRs against BuilderForce tickets; route active work and close only high-confidence stale PRs.',
    run: async ({ env, db, batchSize }) => tally(await runPrReconciliationSweep(env, db, { batchSize }), ['due', 'completed', 'failed', 'prs', 'findings', 'pending']),
  },
  {
    key: 'repo-delivery', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS,
    batchSize: BATCH_SIZES['repo-delivery'],
    description: 'Probe every connected repo (GitHub / GitLab / Bitbucket) for its build verdict + open pulls, so the dashboard reads them without calling a provider.',
    run: async ({ env, db, batchSize }) => tally(await runRepoDeliverySweep(env, db, { batchSize }), ['due', 'probed', 'errors']),
  },
  {
    key: 'gh-actions-reconcile', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS,
    description: 'Ask GitHub whether dispatched runs exist; fail the ones it never scheduled with the real cause.',
    run: async ({ env, db }) => tally(await runGithubActionsReconcile(env, Date.now(), db), ['checked', 'failed', 'stillQueued']),
  },
  {
    key: 'orphaned-draft-prs', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS,
    description: 'Settle the early draft PR of a run that never reached its finalize, judged by the run that opened it: mark it ready when that run succeeded and left commits, close it when the run failed or was cancelled or left nothing. A draft with a live run on the ticket is never touched.',
    run: async ({ env, db }) => tally(await sweepOrphanedDraftPullRequests(env, db), ['checked', 'readied', 'closed', 'skipped']),
  },
  {
    key: 'pr-merge', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS, dispatches: true,
    batchSize: BATCH_SIZES['pr-merge'],
    // Not part of the manager pass: merging is mechanical, high-volume, provider-bound work. Conflict
    // recovery hands a branch back to its ticket's agent, which starts a billable cloud run, so this
    // draws from the shared per-run tenant ceiling and the operator confirms before running it.
    description: "Work each opted-in project's PR merge queue: update the head from its base, poll CI, merge, or retire it to a human.",
    run: async ({ env, budget, controls, batchSize }) => {
      // The SAME switch that pauses the manager's PR work and the reconciler owns this operation too.
      if (!cronSweepEnabled(controls ?? {}, 'pr-ticket-reconciler')) return NOTHING_TO_REPORT;
      const r = await runPrMergeSweep(env, budget, { batchSize });
      return counted({
        projects: r.projects, worked: r.worked, merged: r.merged, dispatched: r.dispatched, queued: r.queued,
        retired: r.retired, notReached: r.notReached, grantedMerged: r.grantedMerged ?? 0, grantedHeld: r.grantedHeld ?? 0,
      });
    },
  },
  {
    key: 'pr-conduct', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS, dispatches: true,
    batchSize: BATCH_SIZES['pr-conduct'],
    // Returning a ticket restarts its agent and a sign-off ask starts a reviewer run, both billable.
    description: "Conduct each opted-in project's review tickets: return unfinished work, ask for outstanding sign-offs, or complete and open the PR.",
    run: async ({ env, budget, controls, batchSize }) => {
      if (!cronSweepEnabled(controls ?? {}, 'pr-ticket-reconciler')) return NOTHING_TO_REPORT;
      return tally(await runPrConductSweep(env, budget, { batchSize }), ['projects', 'worked', 'considered', 'conducted', 'dispatched', 'notReached']);
    },
  },
  {
    key: 'repo-activity', group: 'integrations', mode: 'event', triggeredBy: GITHUB_WEBHOOK, minIntervalMs: EVENT_MIN_INTERVAL_MS,
    batchSize: BATCH_SIZES['repo-activity'],
    description: "Poll each connected repo's commits / PRs / reviews into activity_events.",
    run: async ({ env, db, batchSize }) => tally(await runRepoActivitySweep(env, db, { batchSize }), ['due', 'synced', 'inserted', 'errors']),
  },
  {
    key: 'board-sync', group: 'integrations', mode: 'event', triggeredBy: 'api/src/presentation/routes/boardWebhookRoutes.ts', minIntervalMs: EVENT_MIN_INTERVAL_MS,
    description: 'Poll due external board connections and drain their reverse-sync outbox (provider webhook and "Sync now").',
    run: async ({ env, params }) => tally(await runBoardSyncSweep(env, { tenantId: params?.tenantId }), ['due', 'synced', 'drained', 'errors']),
  },

  // ── lazy: a "Check now", a client poll while the settings page is open, or the next use ───
  {
    key: 'custom-domains', group: 'integrations', mode: 'lazy', triggeredBy: 'api/src/presentation/routes/siteManageRoutes.ts', minIntervalMs: 2 * MINUTE_MS,
    description: 'Re-check custom domains waiting on their DNS proof or certificate; activate the ready ones.',
    run: async ({ env, db }) => tally(await runCustomDomainSweep(env, db), ['checked', 'activated']),
  },
  {
    key: 'sso-domains', group: 'integrations', mode: 'lazy', triggeredBy: 'api/src/presentation/routes/ssoRoutes.ts', minIntervalMs: 2 * MINUTE_MS,
    // A TXT record is published by somebody else's administrator at a moment we cannot predict.
    description: 'Re-check unverified SSO domain claims for their DNS proof; verify the ones that published it.',
    run: async ({ db }) => tally(await runSsoDomainSweep(db), ['checked', 'verified']),
  },
  {
    key: 'publisher-domains', group: 'integrations', mode: 'lazy', triggeredBy: 'api/src/presentation/routes/developerRoutes.ts', minIntervalMs: 2 * MINUTE_MS,
    batchSize: BATCH_SIZES['publisher-domains'],
    description: 'Resolve outstanding publisher domain claims over DNS and promote the ones whose TXT record is live.',
    run: async ({ env, batchSize }) => tally(await runPublisherDomainSweep(env, { batchSize }), ['pending', 'verified', 'errors', 'notReached']),
  },
  {
    key: 'mailbox-push', group: 'integrations', mode: 'lazy', triggeredBy: 'api/src/application/mailbox/mailboxService.ts', minIntervalMs: 10 * MINUTE_MS,
    // The push-subscription machine for connected mailboxes: arm what is unarmed, renew what is expiring,
    // drain what nobody can notify. Renewed on mailbox use inside the renewal window.
    description: 'Arm, renew and drain connected-mailbox push subscriptions so inbound mail keeps arriving by push rather than expiring silently.',
    run: async ({ env, db }) => tally(await runMailboxPushSweep(env, db), ['armed', 'renewed', 'rearmed', 'polled', 'fresh', 'failed', 'pruned']),
  },
];
