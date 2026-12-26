import { MINUTE_MS } from '../../domain/shared/time';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';
import { claimWindow } from '../ratelimit/claimWindow';
/**
 * BYO credential ALERTING — the single place a broken connected account gets both
 * recorded and COMMUNICATED.
 *
 * The store (`providerAuthAlerts`) answers "is this account broken?" for anyone who
 * looks. That is not the same as telling the owner, and the distinction is the whole
 * point of this module: an alert nobody looks at is exactly the failure mode the
 * Integrations page had — the state was knowable, and no human ever learned it.
 *
 * Three surfaces observe breakage, at three very different moments:
 *
 *   a live run's cascade  ──┐
 *   Settings ▸ Test button ─┼─► raiseProviderAuthAlert() ─► store  +  email admins
 *   the daily sweep       ──┘                                          (on TRANSITION)
 *
 * All three route through here so the answer to "when do I hear about it?" is the same
 * one — the first time it breaks, from whichever surface noticed first — instead of
 * depending on which code path happened to see the 401.
 *
 * TRANSITION, not state. The email fires only when a provider that had no live alert
 * gains one. Consequences worth being explicit about:
 *   • a run that keeps hitting the same dead credential mails once, not once per turn;
 *   • the daily sweep re-confirming yesterday's breakage mails nothing;
 *   • recovery is silent — the card simply goes green (and `clearProviderAuthAlert`
 *     re-arms the transition, so the NEXT break is reported again).
 *
 * Notification is strictly advisory: every failure here is swallowed. A workspace whose
 * admins cannot be emailed must still get the alert written, and a live request must
 * never fail because a mail did not send.
 */

import { buildDatabase } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getManagerEmails } from '../approval/approvalNotifier';
import { sendTransactionalEmail } from '../email/sendEmail';
import { sendByoCredentialAlertEmail, type ByoCredentialAlertRow } from '../../infrastructure/email/EmailService';
import { connectionOwnerOf, listOpenRouterConnections } from './openRouterConnectionService';
import {
  authAlertsFromFailovers,
  connectionAuthAlertsFromFailovers,
  loadConnectionAuthAlert,
  loadProviderAuthAlert,
  recordConnectionAuthAlert,
  recordProviderAuthAlert,
  type AuthFailoverLike,
  type ConnectionAuthAlert,
  type ProviderAuthAlert,
} from './providerAuthAlerts';

/** What one raised alert did — so a caller (the sweep) can tally without re-reading. */
interface RaiseAlertOutcome {
  /** The provider had no live alert before this one: the owner has now been told. */
  transitioned: boolean;
  /** Admin addresses the notification went to (empty when nothing was sent). */
  notified: string[];
}

/** How long one notice covers its account: longer than a recorded alert takes to become readable
 *  everywhere, short enough that a later, separate break is told again. */
const NOTICE_WINDOW_MS = 2 * MINUTE_MS;

/** The claim subject of an OpenRouter connection; a provider's subject is its id. */
export const connectionAlertSubject = (connectionId: number): string => `connection:${connectionId}`;

/**
 * May this caller send the notice that `subject` just broke? The stored alert cannot answer that:
 * failures that arrive together all read "no alert yet". One atomic claim picks a single sender.
 */
export async function claimAlertNotice(env: Env, tenantId: number, subject: string): Promise<boolean> {
  return (await claimWindow(env, `${tenantId}:byo-alert:${subject}`, NOTICE_WINDOW_MS)) === null;
}

/**
 * Record an alert and, if this is the first time this provider has broken, email the
 * workspace's owners/managers. `detail` carries the upstream's own diagnostic into the
 * mail so the recipient reads the provider's words, not our paraphrase of them.
 */
export async function raiseProviderAuthAlert(
  env: Env,
  tenantId: number,
  alert: ProviderAuthAlert,
  detail = '',
): Promise<RaiseAlertOutcome> {
  return raiseAuthAlert(
    env, tenantId, alert.provider, alert.provider,
    () => loadProviderAuthAlert(env, tenantId, alert.provider),
    () => recordProviderAuthAlert(env, tenantId, alert),
    alert, detail,
  );
}

/**
 * The same "record, and tell the owner the FIRST time it breaks" contract for ONE named
 * OpenRouter connection.
 *
 * `label` is what the mail names, because a connection has no brand to fall back on: an
 * operator holding "Cheap coders" and "Frontier" must be told WHICH registration stopped
 * working, and a bare "openrouter" would be true and useless.
 */
export async function raiseConnectionAuthAlert(
  env: Env,
  tenantId: number,
  alert: ConnectionAuthAlert,
  label: string,
  detail = '',
): Promise<RaiseAlertOutcome> {
  return raiseAuthAlert(
    env, tenantId, connectionAlertSubject(alert.connectionId), `OpenRouter · ${label}`,
    () => loadConnectionAuthAlert(env, tenantId, alert.connectionId),
    () => recordConnectionAuthAlert(env, tenantId, alert),
    alert, detail,
  );
}

/** Shared transition rule: record always, mail only on healthy → broken. Both subjects run
 *  it so "when do I hear about it?" cannot answer differently per account kind. */
async function raiseAuthAlert(
  env: Env,
  tenantId: number,
  /** The account itself, for the claim — see {@link claimAlertNotice}. */
  subject: string,
  /** How the account is NAMED in the mail — a provider id, or `OpenRouter · <label>`. */
  displayName: string,
  loadPrevious: () => Promise<unknown>,
  record: () => Promise<void>,
  alert: { reason: string; status: number; vendor: string },
  detail: string,
): Promise<RaiseAlertOutcome> {
  const previous = await loadPrevious().catch(reportedFallback(null, {
    source: 'application/llm/byoCredentialAlerting.ts', operation: 'raiseAuthAlert.loadPrevious', context: { tenantId },
  }));
  await record();
  if (previous || !(await claimAlertNotice(env, tenantId, subject))) return { transitioned: false, notified: [] };
  const notified = await notifyBrokenProviders(env, tenantId, [{
    provider: displayName,
    reason: alert.reason,
    status: alert.status,
    vendor: alert.vendor,
    detail,
  }]);
  return { transitioned: true, notified };
}

/**
 * Raise every alert a live cascade's failovers imply — the DISPATCH-observed entry point.
 *
 * Called fire-and-forget from the gateway once a request has already been served, so its
 * cost is off the response path. `authAlertsFromFailovers` yields nothing for a cascade
 * with no owner-actionable failure, which is the overwhelming majority: the common path
 * is one array scan, no reads, no writes, no mail.
 */
export async function raiseProviderAuthAlertsFromFailovers(
  env: Env,
  tenantId: number,
  failovers: ReadonlyArray<AuthFailoverLike>,
): Promise<void> {
  const alerts = authAlertsFromFailovers(failovers);
  // Sequential: the alerts are ≤1 per provider and this runs off the response path, while
  // parallel raises against the same tenant would each build their own DB handle.
  for (const alert of alerts) {
    const detail = failovers.find((f) => f.vendor === alert.vendor)?.detail ?? '';
    await raiseProviderAuthAlert(env, tenantId, alert, detail).catch((error) => { /* advisory */
      reportCaughtError(error, { source: "application/llm/byoCredentialAlerting.ts", operation: "raiseProviderAuthAlertsFromFailovers" });
    });
  }
  await raiseConnectionAlertsFromFailovers(env, tenantId, failovers);
}

/**
 * The OpenRouter-connection half of the dispatch-observed path. Reads the tenant's
 * connections (cached) only when a connection model actually failed, so the common path
 * costs one array scan.
 */
async function raiseConnectionAlertsFromFailovers(
  env: Env,
  tenantId: number,
  failovers: ReadonlyArray<AuthFailoverLike>,
): Promise<void> {
  if (!failovers.some((f) => f.model?.startsWith('openrouter/'))) return;
  try {
    const connections = await listOpenRouterConnections(env, tenantId);
    const owner = connectionOwnerOf(connections);
    for (const alert of connectionAuthAlertsFromFailovers(failovers, owner)) {
      const label = connections.find((c) => c.id === alert.connectionId)?.label ?? `#${alert.connectionId}`;
      const detail = failovers.find((f) => f.model && owner(f.model) === alert.connectionId)?.detail ?? '';
      await raiseConnectionAuthAlert(env, tenantId, alert, label, detail);
    }
  } catch (error) { /* advisory — alerting never fails the request it observed */
    reportCaughtError(error, { source: 'application/llm/byoCredentialAlerting.ts', operation: 'raiseConnectionAlertsFromFailovers' });
  }
}

/**
 * Email a workspace's owners/managers about providers that just broke. Exported so the
 * daily sweep can send ONE mail listing everything it found, rather than one per provider
 * — a workspace whose whole account set lapsed at once should get a single message.
 *
 * Returns the addresses mailed (empty if there are none, or if delivery is unconfigured).
 */
export async function notifyBrokenProviders(
  env: Env,
  tenantId: number,
  rows: readonly ByoCredentialAlertRow[],
): Promise<string[]> {
  if (rows.length === 0) return [];
  try {
    const db = buildDatabase(env);
    const recipients = await getManagerEmails(db, tenantId);
    if (recipients.length === 0) return [];
    const checkedAt = new Date().toISOString();
    await Promise.all(recipients.map((to) => sendTransactionalEmail(
      env,
      db,
      to,
      ({ locale }) => sendByoCredentialAlertEmail(env, to, [...rows], checkedAt, locale),
      // No request in scope on a cron tick, and the gateway path is fire-and-forget —
      // locale resolves from the recipient's stored preference either way.
    ).catch((error) => { /* one undeliverable address must not suppress the others */ 
      reportCaughtError(error, { source: "application/llm/byoCredentialAlerting.ts", operation: "notifyBrokenProviders" });
    })));
    return recipients;
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/byoCredentialAlerting.ts', operation: 'notifyBrokenProviders.recipients' });
    return []; // never let notification failure propagate into a request or a sweep
  }
}
