/**
 * Transactional email delivery.
 *
 * Transport lives in `emailProviders` (an ordered provider chain: Cloudflare Email
 * Sending → Resend → SendPulse); this module assembles and sends. `getEmailProvider()`
 * returns null when no transport is configured so callers degrade gracefully
 * instead of throwing.
 *
 * LOCALIZATION: every template is a registry entry (`emailTemplateRegistry`) rendered
 * from the shared server-side catalog in ./emailMessages — no template holds its own
 * copy, in any language. Each sender takes a trailing `locale` and defaults it to
 * English, so a caller that has not yet been threaded through the resolver keeps
 * today's behaviour exactly. The locale itself is never decided here: callers get it
 * from `application/email/sendEmail`, which is the single seam that also decides
 * whether a send is transactional or lifecycle.
 */

import type { EmailCopy } from './emailMessages';
import { DEFAULT_EMAIL_LOCALE, type EmailLocale } from './emailLocale';
import { renderEmailDocument } from './emailChrome';
import { getEmailProvider, type EmailEnv } from './emailProviders';
import { EmailDeliveryError } from './emailProviderTypes';
import { composeEmail } from './emailTemplateRegistry';
import type { EmailTemplateId, EmailTemplateInputs } from './emailTemplateTypes';

export { EmailDeliveryError } from './emailProviderTypes';
export { isEmailConfigured, type EmailEnv } from './emailProviders';
export { cta, MUTED, p } from './emailChrome';
export type {
  AccountType, ByoCredentialAlertRow, LlmHealthChangeRow, ReleaseDigestItem,
} from './emailTemplateTypes';

/**
 * Send a fully-composed message as-is.
 *
 * Every other sender in this file renders a PLATFORM template — our chrome, our
 * footer, our From. Tenant marketing campaigns are the one case where the body
 * and the From belong to the tenant (they authored it and verified the sending
 * domain), so they cannot go through `deliver`. They must still go through the
 * same provider chain rather than standing up a second HTTP client, which is what
 * this exports.
 *
 * Throws `EmailDeliveryError` when no provider is configured: a campaign that
 * silently sends to nobody is worse than one that fails loudly.
 */
export async function sendRawEmail(
  env: EmailEnv,
  message: { to: string; subject: string; html: string; from?: string },
): Promise<void> {
  const provider = getEmailProvider(env);
  if (!provider) {
    throw new EmailDeliveryError('No email provider is configured', 'resend', null);
  }
  await provider.send(message);
}

/**
 * Assemble + send one message. Every sender funnels through here so the chrome,
 * the `{{Subject}}` / `{{Year}}` / `{{Lang}}` substitution and the provider no-op
 * are written exactly once — including senders that live in their own modules
 * (`spawnParentEmail.ts`) rather than growing this file.
 */
export async function deliver(
  env: EmailEnv,
  args: {
    to: string;
    subject: string;
    body: string;
    locale: EmailLocale;
    copy: EmailCopy;
    vars?: Record<string, string>;
    unsubscribeUrl?: string;
    /** Account-critical messages cannot silently no-op when no provider is configured. */
    requireProvider?: boolean;
  },
): Promise<void> {
  const provider = getEmailProvider(env);
  if (!provider) {
    if (args.requireProvider) {
      throw new EmailDeliveryError('No email provider is configured', 'resend', null);
    }
    return;
  }

  const html = renderEmailDocument({
    body: args.body,
    copy: args.copy,
    subject: args.subject,
    locale: args.locale,
    vars: args.vars,
    unsubscribeUrl: args.unsubscribeUrl,
  });

  await provider.send({ to: args.to, subject: args.subject, html });
}

/** Compose a registered template and deliver it — the one path every platform template takes. */
export async function sendTemplate<K extends EmailTemplateId>(
  env: EmailEnv,
  id: K,
  to: string,
  locale: EmailLocale,
  input: EmailTemplateInputs[K],
): Promise<void> {
  const { copy, ...composed } = composeEmail(id, locale, to, input);
  await deliver(env, { to, locale, copy, ...composed });
}

// ---------------------------------------------------------------------------
// Public send functions — signatures are stable; each is one registry call.
// ---------------------------------------------------------------------------

/** TRANSACTIONAL — the user just asked to sign in. No opt-out. */
export function sendMagicLinkEmail(
  env: EmailEnv,
  to: string,
  name: string,
  magicUrl: string,
  anonId?: string | null,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'magicLink', to, locale, { name, magicUrl, anonId });
}

/** TRANSACTIONAL — the user just requested the code. No opt-out. The code-entry email
 *  carries no link, so the landing anon-id parameter (kept for signature parity with
 *  `sendMagicLinkEmail`) has nothing to attach to. */
export function sendVerificationCodeEmail(
  env: EmailEnv,
  to: string,
  name: string,
  code: string,
  _anonId?: string | null,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'verificationCode', to, locale, { name, code });
}

/**
 * TRANSACTIONAL — sent exactly once, when a user account is first created, from
 * every signup path. Linking a new provider to an existing account is NOT a signup
 * and must not trigger it. `accountType` is optional because a password signup picks
 * its role on the register form while an OAuth signup has none yet — it gets the
 * role-agnostic variant, and the next steps follow from `sendAccountTypeSelectedEmail`.
 */
export function sendWelcomeEmail(
  env: EmailEnv,
  to: string,
  name: string,
  appBaseUrl: string,
  accountType?: EmailTemplateInputs['welcome']['accountType'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'welcome', to, locale, { name, appBaseUrl, accountType });
}

/**
 * TRANSACTIONAL — sent when a user makes the one-time Build-vs-Hired choice (the
 * onboarding gate for OAuth / magic-link accounts, which had no role at signup).
 * Not sent for a password signup — its welcome already carried these steps.
 */
export function sendAccountTypeSelectedEmail(
  env: EmailEnv,
  to: string,
  name: string,
  appBaseUrl: string,
  accountType: EmailTemplateInputs['accountTypeSelected']['accountType'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'accountTypeSelected', to, locale, { name, appBaseUrl, accountType });
}

/** TRANSACTIONAL — account access. Suppressing this would lock the user out. */
export function sendAdminPasswordResetEmail(
  env: EmailEnv,
  to: string,
  magicUrl: string,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'adminPasswordReset', to, locale, { magicUrl });
}

/**
 * TRANSACTIONAL — cold-invite email: tells someone with no Builderforce account that
 * a HUMAN invited them to a workspace. A person-to-person invitation is a
 * relationship message, not marketing. Best-effort — no-ops when no provider is configured.
 */
export function sendWorkspaceInviteEmail(
  env: EmailEnv,
  to: string,
  opts: EmailTemplateInputs['workspaceInvite'] & { locale?: EmailLocale },
): Promise<void> {
  const { locale, ...input } = opts;
  return sendTemplate(env, 'workspaceInvite', to, locale ?? DEFAULT_EMAIL_LOCALE, input);
}

/** TRANSACTIONAL — a human invited this person to collaborate on a Brain chat. Best-effort. */
export function sendChatInviteEmail(
  env: EmailEnv,
  to: string,
  opts: EmailTemplateInputs['chatInvite'] & { locale?: EmailLocale },
): Promise<void> {
  const { locale, ...input } = opts;
  return sendTemplate(env, 'chatInvite', to, locale ?? DEFAULT_EMAIL_LOCALE, input);
}

/** TRANSACTIONAL — a person explicitly invited this address to a shared Creation Session. */
export function sendCreationSessionInviteEmail(
  env: EmailEnv,
  to: string,
  opts: EmailTemplateInputs['creationSessionInvite'] & { locale?: EmailLocale },
): Promise<void> {
  const { locale, ...input } = opts;
  return sendTemplate(env, 'creationSessionInvite', to, locale ?? DEFAULT_EMAIL_LOCALE, input);
}

/** TRANSACTIONAL — operational alert to a configured on-call address when an LLM vendor's status changes. */
export function sendLlmHealthAlertEmail(
  env: EmailEnv,
  to: string,
  changes: EmailTemplateInputs['llmHealthAlert']['changes'],
  timestampIso: string,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'llmHealthAlert', to, locale, { changes, timestampIso });
}

/**
 * TRANSACTIONAL — sent by the daily credential sweep to a WORKSPACE's owners/managers
 * the first time a connected model provider stops working. There is no opt-out that
 * leaves the integration working, so offering one would only produce silently-broken
 * workspaces.
 */
export function sendByoCredentialAlertEmail(
  env: EmailEnv,
  to: string,
  rows: EmailTemplateInputs['byoCredentialAlert']['rows'],
  timestampIso: string,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'byoCredentialAlert', to, locale, { rows, timestampIso });
}

/**
 * TRANSACTIONAL — a workspace's owners are told their stored data crossed 80% or 100% of the
 * plan allowance. Sent at most once a month per threshold; there is no opt-out because at 100%
 * the workspace's writers are paused and the owner is the only person who can act.
 */
export function sendStorageCapNoticeEmail(
  env: EmailEnv,
  to: string,
  input: EmailTemplateInputs['storageCapNotice'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'storageCapNotice', to, locale, input);
}

/**
 * TRANSACTIONAL — a workspace's owners are told their AI credits crossed 80% or 100% of the monthly
 * allowance. Sent at most once a month per threshold; no opt-out, because at 100% paid models are
 * paused and the owner is the only person who can buy credits or upgrade.
 */
export function sendCreditCapNoticeEmail(
  env: EmailEnv,
  to: string,
  input: EmailTemplateInputs['creditCapNotice'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'creditCapNotice', to, locale, input);
}

/**
 * TRANSACTIONAL — a paid workspace's owners are told when their subscription moves to the new
 * price and plan limits. Sent once per workspace by the `plan-change-notice` operation; it
 * ignores the marketing opt-out because it is a notice about money the recipient pays.
 */
export function sendPlanChangeNoticeEmail(
  env: EmailEnv,
  to: string,
  input: EmailTemplateInputs['planChangeNotice'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'planChangeNotice', to, locale, input);
}

/** TRANSACTIONAL — the API wallet's monthly statement to a workspace owner; sent at most once a month (no opt-out: it is the receipt for money moved). */
export function sendApiBalanceStatementEmail(
  env: EmailEnv,
  to: string,
  input: EmailTemplateInputs['apiBalanceStatement'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'apiBalanceStatement', to, locale, input);
}

/** TRANSACTIONAL — an API auto-reload charge was declined and the rule switched itself off; only the owner can act. */
export function sendApiAutoReloadDeclinedEmail(
  env: EmailEnv,
  to: string,
  input: EmailTemplateInputs['apiAutoReloadDeclined'],
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'apiAutoReloadDeclined', to, locale, input);
}

/** TRANSACTIONAL — scheduled report digest; it stops by deleting the schedule, not by unsubscribing. */
export function sendReportEmail(
  env: EmailEnv,
  to: string,
  subject: string,
  report: Record<string, unknown>,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'report', to, locale, { subject, report });
}

/**
 * LIFECYCLE (product_updates) — the weekly release digest. The caller goes through
 * `sendLifecycleEmail`, which checked consent and supplies the `unsubscribeUrl` the
 * template is obliged to render.
 */
export function sendReleaseDigestEmail(
  env: EmailEnv,
  to: string,
  name: string | null,
  items: EmailTemplateInputs['releaseDigest']['items'],
  appBaseUrl: string,
  unsubscribeUrl: string,
  locale: EmailLocale = DEFAULT_EMAIL_LOCALE,
): Promise<void> {
  return sendTemplate(env, 'releaseDigest', to, locale, { name, items, appBaseUrl, unsubscribeUrl });
}
