/**
 * Registry entries for the account and invitation mails (sign-in, verification,
 * welcome, role selection, admin reset, workspace/chat/session invites). Each
 * entry is a pure composer keyed by template id — see `emailTemplateRegistry`.
 */

import { cta, fill, greeting, MUTED, p, render } from './emailChrome';
import type { NextStepsCopy } from './emailMessages';
import type { AccountType, EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

/** Append the landing anon-id (`aid`) to a signup/sign-in URL when present, so a
 *  cross-device email-link open (start on phone, click link on desktop) can adopt
 *  the originating device's anon id and reunite the pre-signup session. No-op when
 *  anonId is absent — fully backward compatible. */
export function appendAnonId(url: string, anonId?: string | null): string {
  if (!anonId) return url;
  return `${url}${url.includes('?') ? '&' : '?'}aid=${encodeURIComponent(anonId)}`;
}

/**
 * The shared next-steps list + CTA for an account type. The COPY lives in the
 * catalog (`emailMessages.nextSteps`), authored once per account type and read by
 * both the welcome email (role known at signup) and the account-type-selected
 * email (picked later) — in every locale. Never re-inline this copy in a second
 * template: the two emails must not drift apart.
 *
 * Emits `{{AppUrl}}` rather than a concrete origin so the `render()` pass does the
 * substitution (and the HTML escaping) uniformly. Every path is a real, reachable
 * route (the freelancer set matches FOR_HIRE_NAV_GROUPS). Paths are NOT localized —
 * they are routes, not copy — which is why they live here and not in the catalog.
 */
const NEXT_STEPS_PATH: Record<AccountType, string> = {
  standard: '/dashboard',
  freelancer: '/freelancer/profile',
};

function nextStepsBlock(plan: NextStepsCopy, accountType: AccountType): string {
  const items = plan.steps
    .map((s) => `        <li style="margin-bottom: 8px;"><strong>${s.label}</strong> — ${s.detail}</li>`)
    .join('\n');

  return p(plan.headline)
    + `
      <ul style="margin: 0 0 16px; padding-left: 20px;">
${items}
      </ul>`
    + cta(`{{AppUrl}}${NEXT_STEPS_PATH[accountType]}`, plan.ctaLabel);
}

const magicLink: EmailComposer<'magicLink'> = (copy, { name, magicUrl, anonId }, to) => ({
  subject: copy.magicLink.subject,
  body: greeting(copy, true)
    + p(copy.magicLink.intro)
    + cta('{{MagicUrl}}', copy.magicLink.cta)
    + p(copy.magicLink.ignoreNote, MUTED),
  vars: { RecipientName: name || to, MagicUrl: appendAnonId(magicUrl, anonId) },
});

const verificationCode: EmailComposer<'verificationCode'> = (copy, { name, code }, to) => ({
  subject: fill(copy.verificationCode.subject, { Code: code }),
  body: greeting(copy, true)
    + p(copy.verificationCode.intro)
    + `
      <p style="text-align:center; margin: 28px 0;">
        <span style="display:inline-block; font-family: 'Courier New', monospace;
                     font-size: 34px; font-weight: 700; letter-spacing: 10px;
                     color: #0f172a; background: #f1f5f9; border: 1px solid #e2e8f0;
                     border-radius: 10px; padding: 16px 28px;">{{Code}}</span>
      </p>`
    + p(copy.verificationCode.expiry)
    + p(copy.verificationCode.ignoreNote, MUTED),
  vars: { RecipientName: name || to, Code: code },
  requireProvider: true,
});

const welcome: EmailComposer<'welcome'> = (copy, { name, appBaseUrl, accountType }, to) => {
  const roleBody = accountType
    ? nextStepsBlock(copy.nextSteps[accountType], accountType)
    : p(copy.welcome.roleUnknownBody)
      + p(copy.welcome.roleUnknownPrompt)
      + cta('{{AppUrl}}/dashboard', copy.welcome.roleUnknownCta);
  return {
    subject: copy.welcome.subject,
    body: greeting(copy, true) + p(copy.welcome.intro) + roleBody + p(copy.common.supportLine, MUTED),
    vars: { RecipientName: name || to, AppUrl: appBaseUrl },
  };
};

const accountTypeSelected: EmailComposer<'accountTypeSelected'> = (copy, { name, appBaseUrl, accountType }, to) => {
  const isFreelancer = accountType === 'freelancer';
  return {
    subject: isFreelancer ? copy.accountTypeSelected.subjectFreelancer : copy.accountTypeSelected.subjectStandard,
    body: greeting(copy, true)
      + p(isFreelancer ? copy.accountTypeSelected.introFreelancer : copy.accountTypeSelected.introStandard)
      + nextStepsBlock(copy.nextSteps[accountType], accountType)
      + p(copy.common.supportLine, MUTED),
    vars: { RecipientName: name || to, AppUrl: appBaseUrl },
  };
};

const adminPasswordReset: EmailComposer<'adminPasswordReset'> = (copy, { magicUrl }, to) => ({
  subject: copy.adminReset.subject,
  body: greeting(copy, false)
    + p(copy.adminReset.body)
    + p(copy.adminReset.instructions)
    + cta('{{MagicUrl}}', copy.adminReset.cta)
    + p(copy.adminReset.note, MUTED),
  vars: { Email: to, MagicUrl: magicUrl },
});

const workspaceInvite: EmailComposer<'workspaceInvite'> = (copy, input, to) => ({
  subject: render(copy.workspaceInvite.subject, {
    InviterName: input.inviterName,
    WorkspaceName: input.workspaceName,
  }),
  body: greeting(copy, false)
    + p(copy.workspaceInvite.body)
    + p(copy.workspaceInvite.pitch)
    + cta('{{SignupUrl}}', copy.workspaceInvite.cta)
    + p(copy.workspaceInvite.note, MUTED),
  vars: {
    InviterName: input.inviterName,
    WorkspaceName: input.workspaceName,
    Role: input.role,
    SignupUrl: input.signupUrl,
    Email: to,
  },
});

const chatInvite: EmailComposer<'chatInvite'> = (copy, input, to) => ({
  subject: render(copy.chatInvite.subject, { InviterName: input.inviterName }),
  body: greeting(copy, false)
    + p(copy.chatInvite.body)
    + p(copy.chatInvite.pitch)
    + cta('{{ChatUrl}}', copy.chatInvite.cta)
    + p(copy.chatInvite.note, MUTED),
  vars: { InviterName: input.inviterName, ChatTitle: input.chatTitle, ChatUrl: input.chatUrl, Email: to },
});

const creationSessionInvite: EmailComposer<'creationSessionInvite'> = (copy, input, to) => ({
  subject: render(copy.creationSessionInvite.subject, { InviterName: input.inviterName }),
  body: greeting(copy, false)
    + p(copy.creationSessionInvite.body)
    + p(copy.creationSessionInvite.pitch)
    + cta('{{SessionUrl}}', copy.creationSessionInvite.cta)
    + p(copy.creationSessionInvite.note, MUTED),
  vars: {
    InviterName: input.inviterName,
    SessionTitle: input.sessionTitle,
    SessionUrl: input.sessionUrl,
    Role: input.role,
    ExpiresAt: input.expiresAt,
    Email: to,
  },
});

export const ACCOUNT_EMAIL_TEMPLATES: Pick<
  EmailTemplateRegistry,
  'magicLink' | 'verificationCode' | 'welcome' | 'accountTypeSelected' | 'adminPasswordReset'
  | 'workspaceInvite' | 'chatInvite' | 'creationSessionInvite'
> = {
  magicLink,
  verificationCode,
  welcome,
  accountTypeSelected,
  adminPasswordReset,
  workspaceInvite,
  chatInvite,
  creationSessionInvite,
};
