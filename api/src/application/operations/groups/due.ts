/**
 * Group `due` — customer-facing schedules (operator decision: no automatic firing).
 *
 * The Operations page shows "N due since HH:MM" and a **Run due now** button over this group.
 * Every operation here is `manual`, and warns when it has not run for an hour.
 */
import type { OperationDef } from '../operationRegistry';
import { BATCH_SIZES } from '../batchSizes';
import { counted, described, tally } from '../operationResult';
import { HOUR_MS } from '../../../domain/shared/time';
import { runMonitorSweep } from '../../monitoring/runMonitorSweep';
import { runEscalationSweep } from '../../incident/runEscalationSweep';
import { runStakeholderReminderSweep } from '../../stakeholderAlignment/StakeholderMapService';
import { runWebhookRetrySweep } from '../../seams/webhookService';
import { runDueReports } from '../../reports/runDueReports';
import { buildScheduledReport } from '../../reports/scheduledReport';
import { runCampaignSendSweep } from '../../marketing/campaignEngine';
import { runSequenceSweep } from '../../sales/sequenceRunner';
import { runSocialCampaignSweep } from '../../social/socialCampaignSweep';
import { runYouTubeUploadSweep } from '../../youtube/youtubeUploadJobs';
import { settleYouTubeUploadBackReferences } from '../../youtube/youtubeUploadSettlement';
import { runDueTriggers } from '../../workflow/runDueTriggers';
import { processPendingCloudWorkflows } from '../../workflow/cloudExecutor';
import { runDueCeremonies } from '../../ceremony/runDueCeremonies';
import { dueSnapshots } from '../../reports/lensSnapshots';
import { runMailboxAutomationSweep } from '../../mailbox/mailboxAutomationService';
import { describeBatchTick, runLlmBatchTick } from '../../llm/batch/runLlmBatchTick';
import { runQaExplorationSweep } from '../../qa/runQaExplorationSweep';

/** Customer-facing schedules go stale after an hour without a run. */
const STALE_AFTER_MS = HOUR_MS;

export const DUE_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'monitors', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Evaluate heartbeat/http/metric monitors; a breach opens an incident and pages on-call.',
    run: async ({ env, db }) => tally(await runMonitorSweep(env, db), ['evaluated', 'breached', 'recovered']),
  },
  {
    key: 'escalation', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Page the next on-call tier for every unacknowledged incident whose timer elapsed.',
    run: async ({ env, db }) => {
      const r = await runEscalationSweep(env, db);
      return counted({ open: r.openIncidents, escalated: r.escalated });
    },
  },
  {
    key: 'stakeholder-escalations', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Emit 24-hour/4-hour stakeholder escalation reminders and record SLA breaches.',
    run: async ({ db }) => {
      const r = await runStakeholderReminderSweep(db);
      return counted({ reminders: r.reminders, breached: r.breached });
    },
  },
  {
    key: 'webhook-retry', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Redeliver failed outbound webhook deliveries with capped exponential backoff.',
    run: async ({ env, db }) => counted({ redelivered: await runWebhookRetrySweep(env, Date.now(), { db }) }),
  },
  {
    key: 'reports', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Generate + email every due report schedule, advancing its next run.',
    run: async ({ env, db }) => {
      const r = await runDueReports(env, (reportDb, s, now) =>
        buildScheduledReport(reportDb, s.reportType, s.tenantId, s.segmentId ?? '', now, {
          subjectKind: s.subjectKind ?? null,
          subjectRef: s.subjectRef ?? null,
        }),
      db);
      return counted({ processed: r.processed });
    },
  },
  {
    key: 'campaign-send', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Advance every in-flight marketing campaign by one batch of recipients.',
    run: async ({ env, db }) => tally(await runCampaignSendSweep(env, db), ['campaigns', 'sent', 'failed']),
  },
  {
    key: 'sequence-cadence', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description:
      'Advance every running sales `sequence` by whatever step each enrolled person is due — '
      + 'email, social post, or a task card for the manual channels. Stops on reply.',
    batchSize: BATCH_SIZES['sequence-cadence'],
    run: async ({ env, db, batchSize }) => tally(await runSequenceSweep(env, new Date(), db, { batchSize }), ['sequences', 'sent', 'stopped', 'failed']),
  },
  {
    key: 'social-publish', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Publish due scheduled social campaigns, and advance any still mid-publish.',
    run: async ({ env, db }) => tally(await runSocialCampaignSweep(env, db), ['campaigns', 'published', 'failed']),
  },
  {
    key: 'youtube-upload', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    // Each run sends a few 8 MiB chunks from the offset Google confirmed, so an upload outlives the
    // request that started it. Settled uploads write back to their campaign post through the one
    // settlement handler.
    description: 'Advance resumable YouTube uploads chunk by chunk from the offset Google confirmed, and settle the campaign posts that queued them.',
    run: async ({ env, db }) => tally(
      await runYouTubeUploadSweep(env, db, { onSettled: settleYouTubeUploadBackReferences }),
      ['uploads', 'progressed', 'succeeded', 'failed'],
    ),
  },
  {
    key: 'wf-triggers', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Fire due schedule/rss workflow triggers, then advance pending cloud workflows.',
    run: async ({ env }) => {
      const triggers = await runDueTriggers(env);
      const workflows = await processPendingCloudWorkflows(env);
      return counted({ due: triggers.due, fired: triggers.fired, errors: triggers.errors, workflows: workflows.workflows, tasks: workflows.tasks });
    },
  },
  {
    key: 'ceremonies', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Open a session for every due ceremony schedule and re-arm its cron.',
    run: async ({ env, db }) => tally(await runDueCeremonies(env, db), ['due', 'opened', 'skipped', 'errors']),
  },
  {
    key: 'lens-snapshots', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description: 'Capture the rolling month/quarter/year lens snapshots per tenant, most-owed tenants first; a failed capture backs its tenant off for one refresh interval.',
    batchSize: BATCH_SIZES['lens-snapshots'],
    run: async ({ env, db, batchSize }) => {
      const r = await dueSnapshots(env, new Date(), db, { batchSize });
      return counted({ captured: r.captured, failedTenants: r.failedTenants });
    },
  },
  {
    key: 'mailbox-automation', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS, dispatches: true,
    description: 'Evaluate unread connected-mailbox messages against AI response rules.',
    run: async ({ env, db, budget }) => tally(
      await runMailboxAutomationSweep(env, db, undefined, budget),
      ['rules', 'matched', 'drafted', 'approvals', 'sent', 'failed'],
    ),
  },
  {
    key: 'llm-batch', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS,
    description:
      'Deferred LLM work (D6): run jobs past their 24h SLA synchronously, settle finished '
      + 'provider batches through their handlers, and submit queued jobs as Anthropic / OpenAI batches.',
    run: async ({ env, db }) => described(describeBatchTick(await runLlmBatchTick(env, db))),
  },
  {
    key: 'qa-sweep', group: 'due', mode: 'manual', staleAfterMs: STALE_AFTER_MS, dispatches: true,
    description: 'Enqueue a heatmap-derived exploration for every due QA schedule.',
    run: async ({ env, db }) => tally(await runQaExplorationSweep(env, db), ['enqueued', 'rearmed']),
  },
];
