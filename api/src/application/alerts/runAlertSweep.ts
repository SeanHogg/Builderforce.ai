import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { eachRow } from '../operations/eachRow';
/**
 * Alert sweep — the scheduled evaluator for user-defined threshold alert rules.
 *
 * Runs on the daily cron. For every ENABLED alert rule it computes the observed
 * value (via {@link evaluateMetric}, which reuses the existing metric collectors),
 * stamps last_evaluated_at, and — when the comparator trips AND the cooldown has
 * elapsed — raises an alert_event and notifies the team over the shared Slack +
 * email channels (the same approvalNotifier helpers approvals/questions use).
 *
 * Best-effort + isolated: every per-tenant / per-alert step is wrapped so one
 * failing rule (or one tenant's bad data) can never abort the rest of the sweep,
 * and a notification failure never blocks the event row being written.
 */

import { asc, eq, gt, inArray } from 'drizzle-orm';
import { readAllKeysetPages } from '../operations/keysetPages';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { alerts, alertEvents, type AlertMetric } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { evaluateMetric } from './metricEvaluators';
import {
  sendSlackNotification,
  sendEmailNotification,
  emailNotificationsEnabled,
  getManagerEmails,
} from '../approval/approvalNotifier';
import { resolveAppBaseUrl, type Env } from '../../env';

export type Comparator = 'gt' | 'lt' | 'gte' | 'lte';

/** Pure comparator predicate — does `value <comparator> threshold` hold? Unknown
 *  comparators are treated as no-match (a rule never fires on a bad operator). */
export function comparatorMatches(value: number, comparator: string, threshold: number): boolean {
  switch (comparator) {
    case 'gt':  return value > threshold;
    case 'lt':  return value < threshold;
    case 'gte': return value >= threshold;
    case 'lte': return value <= threshold;
    default:    return false;
  }
}

/** Has the rule's cooldown elapsed since it last fired? Null lastTriggeredAt =
 *  never fired = eligible. Pure for unit testing. */
export function cooldownElapsed(lastTriggeredAt: Date | null, cooldownHours: number, now: number): boolean {
  if (lastTriggeredAt == null) return true;
  return now - lastTriggeredAt.getTime() >= Math.max(0, cooldownHours) * 3_600_000;
}

/** Human-readable comparator phrase for the alert message. */
const COMPARATOR_PHRASE: Record<Comparator, string> = {
  gt: 'is above', lt: 'is below', gte: 'is at or above', lte: 'is at or below',
};

/** Friendly metric labels for the message copy. */
const METRIC_LABEL: Record<AlertMetric, string> = {
  token_spend_usd:          'Token spend (USD)',
  token_spend_pct_of_cap:   'Token usage (% of cap)',
  cost_per_merged_pr_usd:   'Cost per merged PR (USD)',
  dora_change_failure_rate: 'DORA change-failure rate (%)',
  dora_lead_time_hours:     'DORA lead time (hours)',
  ai_effectiveness_score:   'AI effectiveness score',
  eval_drift:               'Eval drift (drifting groups)',
};

/** Build the alert message a fired rule carries (Slack/email + event row). */
export function buildAlertMessage(
  name: string,
  metric: AlertMetric,
  comparator: string,
  observed: number,
  threshold: number,
): string {
  const label = METRIC_LABEL[metric] ?? metric;
  const phrase = COMPARATOR_PHRASE[comparator as Comparator] ?? comparator;
  return `Alert "${name}": ${label} ${phrase} the threshold (observed ${round(observed)}, threshold ${round(threshold)}).`;
}

function round(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/**
 * Notify the team that an alert fired. Slack + email, both best-effort, both
 * gated on the rule's notify flags AND the env being configured. Returns which
 * channels were actually attempted (for the event's notified_* flags).
 */
export async function notifyAlert(
  env: Env,
  db: Db,
  args: { tenantId: number; message: string; notifySlack: boolean; notifyEmail: boolean },
): Promise<{ slack: boolean; email: boolean }> {
  let slack = false;
  let email = false;
  const link = `${resolveAppBaseUrl(env)}/alerts`;

  if (args.notifySlack && env.SLACK_APPROVAL_WEBHOOK_URL) {
    await sendSlackNotification(env.SLACK_APPROVAL_WEBHOOK_URL, `:rotating_light: ${args.message}\nView alerts: ${link}`);
    slack = true;
  }
  if (args.notifyEmail && emailNotificationsEnabled(env)) {
    const emails = await getManagerEmails(db, args.tenantId);
    if (emails.length > 0) {
      const html = `<p>${escapeHtml(args.message)}</p><p><a href="${link}">View alerts</a></p>`;
      await sendEmailNotification(env, emails, '[Builderforce] Alert triggered', html);
      email = true;
    }
  }
  return { slack, email };
}

/**
 * Evaluate every enabled alert rule across all tenants and fire the ones that
 * trip. Called from the daily cron branch in index.ts.
 */
export async function runAlertSweep(env: Env, db: Db = buildDatabase(env)): Promise<void> {
  const now = Date.now();

  // Every enabled rule is evaluated, so the read is keyset-paged by id (bounded statements, full coverage).
  const rules = await readAllKeysetPages(
    (after: string | undefined, limit: number) => db.select().from(alerts)
      .where(acrossTenants(alerts, 'scheduled_sweep', eq(alerts.enabled, true), after === undefined ? undefined : gt(alerts.id, after)))
      .orderBy(asc(alerts.id))
      .limit(limit),
    (rule) => rule.id,
  );

  // Stamps and fired-event rows are collected and written set-based after the loop
  // (was 2-3 statements per rule); evaluation itself stays per rule.
  const evaluatedIds: string[] = [];
  const events: Array<typeof alertEvents.$inferInsert> = [];

  await eachRow(
    rules,
    {
      source: 'application/alerts/runAlertSweep.ts',
      operation: 'runAlertSweep',
      describe: (rule) => ({ logMessage: `alert=${rule.id} tenant=${rule.tenantId} failed` }),
    },
    async (rule) => {
      const { value } = await evaluateMetric(db, env, {
        tenantId: rule.tenantId,
        metric: rule.metric as AlertMetric,
        scopeKind: rule.scopeKind,
        projectId: rule.projectId,
        teamId: rule.teamId,
        windowDays: rule.windowDays,
      });

      // Always record that we looked.
      evaluatedIds.push(rule.id);

      if (value == null) return; // uncomputable scope → skip (never fire on a gap)
      if (!comparatorMatches(value, rule.comparator, rule.threshold)) return;
      if (!cooldownElapsed(rule.lastTriggeredAt, rule.cooldownHours, now)) return;

      const message = buildAlertMessage(rule.name, rule.metric as AlertMetric, rule.comparator, value, rule.threshold);

      // Stamp the cooldown BEFORE notifying: if the notify (or the batched event write
      // below) fails, the next run must not re-notify past the cooldown. A failed stamp
      // throws to the per-rule catch, so no notification goes out un-stamped. One UPDATE
      // per FIRED rule is fine — fired rules are rare.
      await db.update(alerts).set({ lastTriggeredAt: new Date(now) }).where(scopedToTenant(alerts, rule.tenantId, eq(alerts.id, rule.id)));

      // A notify failure is reported and the event is still recorded (as not notified).
      let notified = { slack: false, email: false };
      await eachRow(
        [rule],
        { source: 'application/alerts/runAlertSweep.ts', operation: 'runAlertSweep', describe: (r) => ({ logMessage: `notify failed alert=${r.id}` }) },
        async (r) => {
          notified = await notifyAlert(env, db, {
            tenantId: r.tenantId,
            message,
            notifySlack: r.notifySlack,
            notifyEmail: r.notifyEmail,
          });
        },
      );

      events.push({
        alertId: rule.id,
        tenantId: rule.tenantId,
        metric: rule.metric,
        observedValue: value,
        threshold: rule.threshold,
        comparator: rule.comparator,
        message,
        notifiedSlack: notified.slack,
        notifiedEmail: notified.email,
      });
    },
  );
  // Each batched write in its own try, so a failed stamp does not drop the event rows.
  const writes: Array<{ what: string; write: () => Promise<unknown> }> = [];
  if (evaluatedIds.length > 0) {
    writes.push({ what: 'lastEvaluatedAt stamp', write: () => db.update(alerts).set({ lastEvaluatedAt: new Date(now) }).where(acrossTenants(alerts, 'scheduled_sweep', inArray(alerts.id, evaluatedIds))) });
  }
  if (events.length > 0) {
    writes.push({ what: 'alert_events insert', write: () => db.insert(alertEvents).values(events) });
  }
  await eachRow(
    writes,
    { source: 'application/alerts/runAlertSweep.ts', operation: 'runAlertSweep', describe: (w) => ({ logMessage: `${w.what} failed` }) },
    async (w) => { await w.write(); },
  );
}
