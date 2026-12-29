import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Approval/question notification fan-out — the single place that tells humans an
 * agent has bubbled something up.
 *
 * Both entry points share this so a self-hosted approval ([approvalRoutes.ts])
 * and a cloud agent's `ask_human` question ([cloudAgentEngine.ts]) notify the
 * team identically: Slack webhook + email to every manager/owner. (Per-surface
 * delivery — the agentHost relay push, or the cloud execution stream — stays at
 * the call site, since the transport differs.)
 */
import { eq } from 'drizzle-orm';
import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { users } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { getEmailProvider, isEmailConfigured, type EmailEnv } from '../../infrastructure/email/emailProviders';
import { resolveAppBaseUrl } from '../../env';
import { listTenantRecipients } from '../tenant/tenantRecipients';

interface NotifierEnv extends EmailEnv {
  SLACK_APPROVAL_WEBHOOK_URL?: string;
  APP_URL?: string;
}

export async function sendSlackNotification(webhookUrl: string, text: string): Promise<void> {
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  }).catch((error) => { /* best-effort */ 
    reportCaughtError(error, { source: "application/approval/approvalNotifier.ts", operation: "sendSlackNotification" });
  });
}

/**
 * Post to an MS Teams Incoming Webhook. Teams' webhook expects a MessageCard (or an
 * Adaptive Card) — we send a compact MessageCard with a title + text. Best-effort,
 * mirroring the Slack sender. `themeColor` tints the card accent (e.g. severity red).
 */
export async function sendTeamsNotification(
  webhookUrl: string,
  title: string,
  text: string,
  themeColor = 'D7263D',
): Promise<void> {
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      '@type': 'MessageCard',
      '@context': 'https://schema.org/extensions',
      themeColor,
      summary: title,
      title,
      text,
    }),
  }).catch((error) => { /* best-effort */ 
    reportCaughtError(error, { source: "application/approval/approvalNotifier.ts", operation: "sendTeamsNotification" });
  });
}

/** Whether any email transport is configured — the gate every notification fan-out checks before resolving recipients. */
export const emailNotificationsEnabled = isEmailConfigured;

/**
 * Email a notification to each recipient through the provider chain (Cloudflare →
 * Resend → SendPulse) — the same transport as every other mail. Best-effort: one
 * recipient's failure is reported and never blocks the others. One message per
 * recipient, so addresses are never exposed to each other.
 */
export async function sendEmailNotification(
  env: EmailEnv,
  to: string[],
  subject: string,
  html: string,
): Promise<void> {
  const provider = getEmailProvider(env);
  if (!provider) return;
  for (const recipient of to) {
    await provider.send({ to: recipient, subject, html }).catch((error) => { /* best-effort */
      reportCaughtError(error, { source: "application/approval/approvalNotifier.ts", operation: "sendEmailNotification" });
    });
  }
}

/** Manager/owner email addresses for a tenant — the notification recipients. */
export async function getManagerEmails(db: Db, tenantId: number): Promise<string[]> {
  const rows = await listTenantRecipients(db, tenantId);
  return rows.map((r) => r.email);
}

/**
 * Notify the team that an agent raised a new request that needs a human. One call
 * → Slack + email, both best-effort and both no-ops when their config is unbound.
 * `kind` colours the copy ('question' reads as a blocked agent asking for help;
 * 'approval' as an action awaiting sign-off).
 */
export async function notifyApprovalRequested(
  env: NotifierEnv,
  db: Db,
  args: { tenantId: number; approvalId: string; kind: string; actionType: string; description: string },
): Promise<void> {
  const link = `${resolveAppBaseUrl(env)}/approvals/${args.approvalId}`;
  const isQuestion = args.kind === 'question' || args.kind === 'feedback';
  const verb = isQuestion ? 'needs your input' : 'requires your approval';

  if (env.SLACK_APPROVAL_WEBHOOK_URL) {
    const icon = isQuestion ? ':raising_hand:' : ':bell:';
    await sendSlackNotification(
      env.SLACK_APPROVAL_WEBHOOK_URL,
      `${icon} *An agent ${verb}* (${args.actionType})\n${args.description}\n` +
      `${isQuestion ? 'Answer' : 'Approve or reject'} at: ${link}`,
    );
  }

  if (emailNotificationsEnabled(env)) {
    const emails = await getManagerEmails(db, args.tenantId);
    if (emails.length > 0) {
      const subject = `[Builderforce] ${isQuestion ? 'An agent needs your input' : 'Approval required'}: ${args.actionType}`;
      const html = `<p>An agent ${verb}.</p>
<ul>
  <li><strong>${isQuestion ? 'Question' : 'Action'}:</strong> ${escapeHtml(args.actionType)}</li>
  <li><strong>Detail:</strong> ${escapeHtml(args.description)}</li>
</ul>
<p><a href="${link}">${isQuestion ? 'Answer the agent' : 'Review approval'}</a></p>`;
      await sendEmailNotification(env, emails, subject, html);
    }
  }
}

/**
 * Tell the ONE person a self-owned approval belongs to (a Synapse step on their own
 * desktop) that it is waiting — never the team: no Slack channel, no manager email.
 * Best-effort and a no-op without email config, like the team fan-out.
 */
export async function notifyRequesterOfOwnApproval(
  env: NotifierEnv,
  db: Db,
  args: { userId: string; description: string },
): Promise<void> {
  if (!emailNotificationsEnabled(env)) return;
  const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, args.userId)).limit(1);
  if (!row?.email) return;
  const link = `${resolveAppBaseUrl(env)}/workforce?tab=approvals`;
  await sendEmailNotification(
    env,
    [row.email],
    '[Builderforce] BuilderForce Desktop is waiting for your approval',
    `<p>${escapeHtml(args.description)}</p><p><a href="${link}">Approve or decline</a></p>`,
  );
}
