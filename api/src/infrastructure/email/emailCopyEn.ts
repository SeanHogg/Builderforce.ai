/** English email catalog — the source locale. Shape: {@link EmailCopy}. */
import type { EmailCopy } from './emailCopyTypes';

export const en: EmailCopy = {
  common: {
    greeting: 'Hi {{RecipientName}},',
    greetingAnonymous: 'Hi,',
    footerRights: '&copy; {{Year}} Builderforce. All rights reserved.',
    supportLine: 'Need a hand getting started? Just reply to this email — a human reads it.',
    unsubscribeLine: 'You are receiving this because you have a Builderforce account.',
    unsubscribeLabel: 'Unsubscribe',
  },
  magicLink: {
    subject: 'Your Builderforce sign-in link',
    intro: 'Click the button below to sign in to your Builderforce account. This link expires in '
      + '<strong>15 minutes</strong> and can only be used once.',
    cta: 'Sign in to Builderforce',
    ignoreNote: 'If you did not request this, you can safely ignore this email — the link will '
      + 'expire on its own.',
  },
  verificationCode: {
    subject: 'Your Builderforce verification code: {{Code}}',
    intro: 'Welcome to Builderforce! Enter this code to confirm your email address and activate '
      + 'your account:',
    expiry: 'This code expires in <strong>15 minutes</strong>.',
    ignoreNote: 'If you did not create a Builderforce account, you can safely ignore this email — '
      + 'no account will be activated without this code.',
  },
  welcome: {
    subject: 'Welcome to Builderforce',
    intro: 'Welcome to Builderforce — your account is live.',
    roleUnknownBody: 'Builderforce gives you an AI workforce that plans, codes, reviews and ships '
      + 'alongside your team — or connects you to teams hiring for that work.',
    roleUnknownPrompt: 'Pick how you want to use it when you sign in, and we will point you at the '
      + 'right first steps.',
    roleUnknownCta: 'Get started',
  },
  accountTypeSelected: {
    subjectStandard: 'Your Builderforce workspace is ready',
    subjectFreelancer: "You're set up to find work on Builderforce",
    introStandard: 'Your account is set up to <strong>Build</strong> — projects, boards and an AI '
      + 'workforce.',
    introFreelancer: 'Your account is set up as a <strong>Hired</strong> profile — for finding work.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce gives you an AI workforce that plans, codes, reviews and ships '
        + 'alongside your team. Three things worth doing first:',
      steps: [
        { label: 'Create a project', detail: 'and connect the repository you want worked on.' },
        { label: 'Hire an agent', detail: 'from the workforce, then assign it a ticket on your board.' },
        { label: 'Invite your team', detail: 'so everyone shares the same board, agents and context.' },
      ],
      ctaLabel: 'Open your dashboard',
    },
    freelancer: {
      headline: 'Your account is set up for finding work. Teams search this talent pool by skill '
        + 'and availability, so three things get you in front of them:',
      steps: [
        { label: 'Complete your profile', detail: 'skills, rate and availability — it is what teams match on.' },
        { label: 'Publish it', detail: 'an unpublished profile is private and will not appear in search.' },
        { label: 'Browse open gigs', detail: 'and put yourself forward for the ones that fit.' },
      ],
      ctaLabel: 'Complete your profile',
    },
  },
  adminReset: {
    subject: 'Your Builderforce account access has been reset',
    body: 'An administrator has reset access for your Builderforce account (<strong>{{Email}}</strong>).',
    instructions: 'Click the button below to sign in. Once in, you can update your password from '
      + '<strong>Settings → Account</strong>. This link expires in <strong>24 hours</strong>.',
    cta: 'Sign in to Builderforce',
    note: 'If you did not expect this, contact your administrator or reach out to support.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} invited you to {{WorkspaceName}} on Builderforce',
    body: '<strong>{{InviterName}}</strong> invited you to join the <strong>{{WorkspaceName}}</strong> '
      + 'workspace on Builderforce as a <strong>{{Role}}</strong>.',
    pitch: 'Builderforce.ai is your AI agent workforce — build, train and govern AI agents that ship '
      + 'code, run workflows and connect your systems.',
    cta: 'Accept your invitation',
    note: 'Sign up with this email address ({{Email}}) and you will join {{WorkspaceName}} '
      + 'automatically. If you were not expecting this, you can ignore this email.',
  },
  chatInvite: {
    subject: '{{InviterName}} invited you to a chat on Builderforce',
    body: '<strong>{{InviterName}}</strong> invited you to collaborate on the chat '
      + '<strong>{{ChatTitle}}</strong> in Builderforce.',
    pitch: 'Open Builderforce to join the conversation, share ideas and work together with the team '
      + 'and its AI agents.',
    cta: 'Open the chat',
    note: 'Sign in with this email address ({{Email}}) to join. If you were not expecting this, you '
      + 'can ignore this email.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} invited you to a Canvas on Builderforce',
    body: '<strong>{{InviterName}}</strong> invited you to collaborate on the Canvas '
      + '<strong>{{SessionTitle}}</strong> as a <strong>{{Role}}</strong>.',
    pitch: 'Open the shared Canvas to build with the team and its AI agents in one live session.',
    cta: 'Open the Canvas',
    note: 'Use this email address ({{Email}}) to join. The invitation expires on {{ExpiresAt}}. '
      + 'If you were not expecting this, you can ignore this email.',
  },
  llmHealth: {
    intro: 'The daily LLM vendor health probe detected status changes for {{Count}} vendors.',
    runAt: 'Run at {{Timestamp}}',
    columnVendor: 'Vendor',
    columnStatus: 'Status',
    columnModels: 'Models',
    okOfProbed: '{{Ok}} / {{Probed}} ok',
    failedModels: 'failed models:',
    reviewLine: 'Review the per-model breakdown at',
  },
  byoCredential: {
    subject: 'Action needed: your {{Providers}} connection stopped working',
    intro: 'Our daily check found <strong>{{Count}}</strong> connected model provider(s) in your workspace that are no longer working.',
    impact: 'Until this is fixed, work that should run on your own account is falling back to other models — or not running at all.',
    checkedAt: 'Checked at {{Timestamp}}',
    columnProvider: 'Provider',
    columnObserved: 'What we saw',
    columnAction: 'What to do',
    remedyRejected: 'The credential was refused. Reconnect this account or paste a new API key.',
    remedyNotEntitled: 'The account signed in, but its plan does not cover this model surface. Upgrade the plan or connect a different account.',
    remedyCapacity: 'The credential is fine, but the account is out of budget. Top up credits or raise the spend limit — no need to reconnect.',
    remedyUnresolved: 'The stored credential could not be used at all (revoked, expired, or saved in another workspace). Reconnect it here.',
    cta: 'Fix it in Settings → Integrations',
    quietNote: 'We only email the first time a provider breaks — you will not get this again until it recovers and breaks anew.',
  },
  storageCap: {
    subject80: 'Your Builderforce workspace is {{Percent}}% full',
    subject100: 'Your Builderforce workspace has reached its storage limit',
    intro80: 'Your workspace has used <strong>{{Percent}}%</strong> of its stored-data allowance.',
    intro100: 'Your workspace has reached its stored-data allowance, so new chats, canvas edits, uploads and other additions are paused.',
    usage: 'Used {{Used}} of {{Cap}}.',
    impact100: 'You can still read, export and delete anything. Deleting old chats or canvases frees space immediately, or you can upgrade your plan for more room.',
    cta: 'Manage storage and plan',
    note: 'You receive this because you own this workspace. We send it once a month at each threshold.',
  },
  creditCap: {
    subject80: 'Your Builderforce workspace has used {{Percent}}% of its AI credits',
    subject100: 'Your Builderforce workspace is out of AI credits',
    intro80: 'Your workspace has used <strong>{{Percent}}%</strong> of this month\'s AI credits.',
    intro100: 'Your workspace has used all of its AI credits, so paid models are paused. Auto keeps working.',
    usage: '{{Remaining}} of {{Allowance}} monthly credits left.',
    impact100: 'Buy a credit pack or upgrade your plan to keep using paid models now. Your monthly allowance refills when the next billing period starts.',
    cta: 'Buy credits or upgrade',
    note: 'You receive this because you own this workspace. We send it once a month at each threshold.',
  },
  planChange: {
    subject: 'Your Builderforce {{Plan}} plan is changing on {{Date}}',
    intro: 'We are updating the <strong>{{Plan}}</strong> plan with a new allowance model and a lower price.',
    schedule: 'Your current limits stay in force until your next renewal on <strong>{{Date}}</strong>. From that date your subscription moves to the new price and the new plan limits apply.',
    nothingToDo: 'You do not need to do anything. The price change happens automatically at renewal, with no proration and no extra charge.',
    managedAgentHost: 'Your Managed AgentHost add-on also moves to its new, lower price at its own next renewal, with no proration.',
    cta: 'See the new plan details',
    note: 'You receive this because you own a paid workspace. It is a one-time notice about your subscription.',
  },
  apiWallet: {
    statementSubject: 'Your Builderforce API statement for {{Month}}',
    statementIntro: 'Here is what moved through your API balance in <strong>{{Month}}</strong>.',
    opening: 'Opening balance',
    topUps: 'Top-ups',
    refunds: 'Refunds and chargebacks',
    closing: 'Closing balance',
    reasonTokens: 'Model usage',
    reasonRequestFee: 'Request fees',
    reasonByoServiceFee: 'Own-key service fee',
    reasonSavingsShare: 'Router savings share',
    reasonOther: 'Other charges',
    statementCta: 'Open billing',
    statementNote: 'You receive this because you own this workspace. We send it once a month.',
    declinedSubject: 'Your Builderforce API auto-reload was declined',
    declinedIntro: 'We tried to reload your API balance by <strong>{{Amount}}</strong> and the card was declined, so auto-reload is now switched off.',
    declinedImpact: 'API calls stop when the balance reaches zero. Top up the balance or update your card, then turn auto-reload back on.',
    declinedCta: 'Open billing',
    declinedNote: 'You receive this because you own this workspace.',
  },
  report: {
    intro: 'Your scheduled <strong>{{ReportType}}</strong> report is ready.',
    noData: 'No data for this period.',
    cta: 'Open in Builderforce',
    sectionProjects: 'Projects',
    sectionPortfolios: 'Portfolios',
    sectionAssignees: 'By assignee',
    sectionRecentPrs: 'Recent PRs',
    sectionInsights: 'Insights',
    sectionStalePrs: 'Stale PRs',
    columns: {
      project: 'Project',
      portfolio: 'Portfolio',
      status: 'Status',
      deploys: 'Deploys',
      changeFailureRate: 'CFR %',
      leadTime: 'Lead (h)',
      rework: 'Rework %',
      stuck: 'Stuck',
      done: 'Done',
      open: 'Open',
      aiSpend: 'AI $',
      okrProgress: 'OKR %',
      blocked: 'Blocked',
      assignee: 'Assignee',
      kind: 'Kind',
      completed: 'Completed',
      title: 'Title',
      repo: 'Repo',
      age: 'Age (h)',
    },
  },
  releaseDigest: {
    subject: "What's new in Builderforce this week",
    intro: 'Here is what shipped since your last update — {{Count}} things your team can use today.',
    cta: "See what's new",
    outro: 'You are receiving product updates because you have a Builderforce account. '
      + 'Manage which emails you get in Settings → Email.',
    categories: {
      new: 'New',
      improvement: 'Improved',
      fix: 'Fixed',
    },
  },
  shareInvitation: {
    personalLink: 'This link is personal to you. Do not forward it — whoever holds it can answer as you.',
    openForm: 'Open the form',
    reviewAndSign: 'Review and sign',
    reviewAndAcknowledge: 'Review and acknowledge',
    reminderSubject: 'Reminder: {{Title}}',
    formInvitationBody: 'You have been asked to answer "{{Title}}".',
    signInvitationBody: 'You have been asked to sign "{{Title}}".',
    acknowledgeInvitationBody: 'You have been asked to acknowledge "{{Title}}".',
    formReminderBody: 'You have not yet answered "{{Title}}". Your link is below — it replaces the one you were sent.',
    signReminderBody: 'You have not yet signed "{{Title}}". Your link is below — it replaces the one you were sent.',
    acknowledgeReminderBody: 'You have not yet acknowledged "{{Title}}". Your link is below — it replaces the one you were sent.',
    formClosesNote: 'This form closes on {{Date}}.',
    requestExpiresNote: 'This request expires on {{Date}}.',
    payInvoice: 'View and pay',
    viewInvoice: 'View the invoice',
    invoiceSubject: 'Invoice {{Reference}}',
    invoiceIssuedBody: 'Invoice {{Reference}} for {{Amount}} is ready. Payment is due {{Date}}.',
    invoiceChaseBody: '{{Amount}} is outstanding on invoice {{Reference}}.',
    invoiceOverdueChaseBody: '{{Amount}} is outstanding on invoice {{Reference}}, which was due {{Date}}.',
    invoiceDueNote: 'Due {{Date}}.',
  },
};
