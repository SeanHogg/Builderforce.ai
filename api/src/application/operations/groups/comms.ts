/**
 * Group `comms` — reminders, digests and notices to people outside the product.
 * Every operation is `manual`: the operator decides when a batch goes out.
 */
import type { OperationDef } from '../operationRegistry';
import { BATCH_SIZES } from '../batchSizes';
import { described, tally } from '../operationResult';
import { runReleaseDigest } from '../../email/releaseDigest';
import { runPlanChangeNotice } from '../../billing/planChange/planChangeNotice';
import { runPlanPriceMigrate } from '../../billing/planChange/planPriceMigrate';
import { runSignatureReminderSweep } from '../../signature/runSignatureReminderSweep';
import { runFormReminderSweep } from '../../collection/formInvitations';
import { runCollectionsSweep } from '../../finance/collectionsLadder';
import { runJobAlertSweep } from '../../marketplace/jobAlerts';
import { describeTrialReminders, runSpawnTrialReminderSweep } from '../../spawn/spawnTrial';

export const COMMS_OPERATIONS: readonly OperationDef[] = [
  {
    key: 'release-digest', group: 'comms', mode: 'manual',
    // `complete=0` means the run hit its per-invocation send ceiling and left the audience part-mailed.
    // That is a normal outcome for a large base (the next run resumes at the persisted cursor), but it
    // must be visible, because the notes stay unstamped until it drains.
    description: 'Mail every published release note not yet sent to consenting users.',
    batchSize: BATCH_SIZES['release-digest'],
    run: async ({ env, db, params, batchSize }) => {
      const r = await runReleaseDigest(env, db, { maxSends: batchSize, ...(params?.noteIds ? { noteIds: params.noteIds } : {}) });
      return {
        summary: null,
        counts: { notes: r.notes, sent: r.sent, suppressed: r.suppressed, failed: r.failed, incomplete: r.complete ? 0 : 1 },
        detail: r,
      };
    },
  },
  {
    key: 'plan-change-notice', group: 'comms', mode: 'manual',
    // Transactional, owners of PAID workspaces only, once per workspace. It also stamps each
    // workspace's `limits_effective_from` from its subscription's renewal date, which is what keeps
    // existing subscribers on their current limits until then. A workspace with no reachable owner
    // is counted as `skipped` and picked up again on the next run.
    description: 'Mail the owners of every paid workspace once about the plan change, and keep each subscriber on its current limits until its next renewal.',
    batchSize: BATCH_SIZES['plan-change-notice'],
    run: async ({ env, db, batchSize }) => tally(await runPlanChangeNotice(env, db, { batchSize }), ['candidates', 'mailed', 'stamped', 'skipped', 'failed']),
  },
  {
    key: 'plan-price-migrate', group: 'comms', mode: 'manual', after: 'plan-change-notice',
    // Moves nobody who has not been noticed, and nobody before their renewal. It starts Stripe
    // writes across tenants, so the operator confirms before running it.
    description: 'At or after renewal, move each noticed paid subscription to the new Stripe price (no proration).',
    dispatches: true,
    batchSize: BATCH_SIZES['plan-price-migrate'],
    run: async ({ env, db, batchSize }) => tally(await runPlanPriceMigrate(env, db, { batchSize }), ['candidates', 'migrated', 'alreadyOnPrice', 'missingPrice', 'skipped', 'failed']),
  },
  {
    key: 'signature-reminders', group: 'comms', mode: 'manual',
    // `declined` is terminal and is NOT completion, so a `!== 'pending'` test would chase somebody who
    // has already refused.
    description:
      'Expire signature requests past their date, then nudge every party who still owes '
      + 'an answer on one that has gone quiet for longer than it declared.',
    run: async ({ env, db }) => tally(await runSignatureReminderSweep(env, new Date(), db), ['expired', 'reminded', 'failed']),
  },
  {
    key: 'form-reminders', group: 'comms', mode: 'manual',
    // For `namedRecipients`, `form_recipients` IS the roster and `responded_at` is the answer. Each
    // reminder RE-ISSUES the recipient credential so the message can carry a link that opens.
    description: 'Chase every named recipient of an open form who has not answered it, on the cadence the form declared.',
    run: async ({ env, db }) => tally(await runFormReminderSweep(env, new Date(), db), ['chased', 'reminded', 'failed']),
  },
  {
    key: 'collections', group: 'comms', mode: 'manual',
    // `notify` is the DEFAULT mode, so on most workspaces this records the rung that is due and tells
    // the board rather than emailing a customer. The (tenant, invoice, step) index is unique, so a
    // re-run cannot chase the same customer twice for the same rung.
    description:
      'Climb one rung of the collections ladder on every overdue invoice, and rewrite '
      + '`ageingDays` on every canvas invoice card from its own due date.',
    batchSize: BATCH_SIZES['collections'],
    run: async ({ env, db, batchSize }) => tally(await runCollectionsSweep(env, db, new Date(), { batchSize }), ['sent', 'queued', 'aged', 'failed', 'skipped']),
  },
  {
    key: 'job-alerts', group: 'comms', mode: 'manual',
    // A standing job search is a digest ("here is what appeared since the last run"), so one run is one
    // notification per alert rather than a stream of single-posting pings.
    description: 'Evaluate every enabled job alert (`saved_searches`, scope=listing) against the postings created since it last ran, and notify the seeker.',
    run: async ({ env, db }) => tally(await runJobAlertSweep(env, db), ['evaluated', 'matched', 'notified', 'failed']),
  },
  {
    key: 'spawn-trial-reminders', group: 'comms', mode: 'manual',
    // The notices are day-granular and `dueTrialNotice` sends only the latest one due, so a missed day
    // never doubles up.
    description: "Email each Roblox builder free trial's grown-up when it is halfway, on its last day and when it ends; mark ended trials",
    run: async ({ env, db }) => described(describeTrialReminders(await runSpawnTrialReminderSweep(db, env))),
  },
];
