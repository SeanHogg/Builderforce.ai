/**
 * THE server-side message catalog for transactional + lifecycle email.
 *
 * One module, every template, every locale. Templates read from here and NOWHERE
 * else — there is deliberately no per-template locale map, because the moment a
 * second one exists the two drift and a user gets a half-translated mail.
 *
 * `EmailCopy` is an exhaustive interface rather than a loose record, so
 * `Record<EmailLocale, EmailCopy>` makes the compiler the completeness check:
 * adding a string to one locale fails the build until all five have it. That is
 * the whole reason the shape is typed this tightly — a missing key must be a
 * compile error, never a silently-English line in a Chinese email.
 *
 * Interpolation uses the same `{{Name}}` placeholders the HTML templates already
 * use, so a translated string flows through the existing `render()` pass and gets
 * the same HTML escaping. Never pre-interpolate a value into a catalog string.
 *
 * A note on what is NOT here: the scheduled-report SUMMARY table derives its row
 * labels from arbitrary report data keys at runtime (`humanizeKey`), so those
 * cannot be translated ahead of time. The report's CHROME — intro, section
 * titles, known column headers, CTA — is translated below; unknown data keys stay
 * as authored. That boundary is intentional and is the only untranslated text a
 * recipient can see.
 */

import { DEFAULT_EMAIL_LOCALE, type EmailLocale } from './emailLocale';

/** The next-steps plan shared by the welcome and account-type-selected mails. */
export interface NextStepsCopy {
  headline: string;
  steps: { label: string; detail: string }[];
  ctaLabel: string;
}

export interface EmailCopy {
  /** Chrome shared by every template. */
  common: {
    /** Greeting line; `{{RecipientName}}` is substituted by render(). */
    greeting: string;
    /** Greeting for mails sent to an address with no known name (invites, resets). */
    greetingAnonymous: string;
    /** `{{Year}}` is substituted by render(). */
    footerRights: string;
    supportLine: string;
    /** Lifecycle-only footer. `{{UnsubscribeUrl}}` is substituted by render(). */
    unsubscribeLine: string;
    unsubscribeLabel: string;
  };
  magicLink: {
    subject: string;
    intro: string;
    cta: string;
    ignoreNote: string;
  };
  verificationCode: {
    /** `{{Code}}` is substituted by render(). */
    subject: string;
    intro: string;
    expiry: string;
    ignoreNote: string;
  };
  welcome: {
    subject: string;
    intro: string;
    /** Shown when the account's role is not yet known (OAuth signup). */
    roleUnknownBody: string;
    roleUnknownPrompt: string;
    roleUnknownCta: string;
  };
  accountTypeSelected: {
    subjectStandard: string;
    subjectFreelancer: string;
    introStandard: string;
    introFreelancer: string;
  };
  /** Keyed by `users.account_type`. */
  nextSteps: {
    standard: NextStepsCopy;
    freelancer: NextStepsCopy;
  };
  adminReset: {
    subject: string;
    /** `{{Email}}` is substituted by render(). */
    body: string;
    instructions: string;
    cta: string;
    note: string;
  };
  workspaceInvite: {
    /** `{{InviterName}}` / `{{WorkspaceName}}` are substituted by render(). */
    subject: string;
    body: string;
    pitch: string;
    cta: string;
    /** `{{Email}}` / `{{WorkspaceName}}` are substituted by render(). */
    note: string;
  };
  chatInvite: {
    subject: string;
    body: string;
    pitch: string;
    cta: string;
    note: string;
  };
  creationSessionInvite: {
    subject: string;
    body: string;
    pitch: string;
    cta: string;
    note: string;
  };
  llmHealth: {
    /** `{{Count}}` is substituted by render(). */
    intro: string;
    runAt: string;
    columnVendor: string;
    columnStatus: string;
    columnModels: string;
    /** `{{Ok}}` / `{{Probed}}` are substituted by render(). */
    okOfProbed: string;
    failedModels: string;
    reviewLine: string;
  };
  /** Daily BYO credential sweep — a CUSTOMER-facing alert that a connected model
   *  provider stopped working. Localized subject included (unlike llmHealth, whose
   *  subject stays machine-shaped for ops routing). */
  byoCredential: {
    /** `{{Providers}}` is substituted by fill(). */
    subject: string;
    /** `{{Count}}` is substituted by fill(). */
    intro: string;
    impact: string;
    /** `{{Timestamp}}` is substituted by fill(). */
    checkedAt: string;
    columnProvider: string;
    columnObserved: string;
    columnAction: string;
    /** Remediation sentence per `ProviderAuthAlertReason` — the whole point of
     *  classifying the failure instead of saying "reconnect" to everyone. */
    remedyRejected: string;
    remedyNotEntitled: string;
    remedyCapacity: string;
    remedyUnresolved: string;
    cta: string;
    quietNote: string;
  };
  /** The 80% / 100% storage-allowance notice to a workspace's owners. `{{Used}}`, `{{Cap}}`
   *  and `{{Percent}}` are substituted by fill(). */
  storageCap: {
    subject80: string;
    subject100: string;
    intro80: string;
    intro100: string;
    usage: string;
    impact100: string;
    cta: string;
    note: string;
  };
  /** The 80% / 100% AI-credit notice to a workspace's owners. `{{Percent}}`, `{{Remaining}}` and
   *  `{{Allowance}}` are substituted by fill(). */
  creditCap: {
    subject80: string;
    subject100: string;
    intro80: string;
    intro100: string;
    usage: string;
    impact100: string;
    cta: string;
    note: string;
  };
  /** The one-time plan-change notice to a paid workspace's owners. `{{Plan}}` and `{{Date}}` are substituted by fill(). */
  planChange: {
    subject: string;
    intro: string;
    schedule: string;
    nothingToDo: string;
    /** Added when the workspace has a Managed AgentHost add-on: it moves to its new price at its own renewal. */
    managedAgentHost: string;
    cta: string;
    note: string;
  };
  /** The API wallet's monthly statement and auto-reload decline notice. `{{Month}}` and `{{Amount}}` are substituted by fill(). */
  apiWallet: {
    statementSubject: string;
    statementIntro: string;
    opening: string;
    topUps: string;
    refunds: string;
    closing: string;
    reasonTokens: string;
    reasonRequestFee: string;
    reasonByoServiceFee: string;
    reasonSavingsShare: string;
    reasonOther: string;
    statementCta: string;
    statementNote: string;
    declinedSubject: string;
    declinedIntro: string;
    declinedImpact: string;
    declinedCta: string;
    declinedNote: string;
  };
  report: {
    /** `{{ReportType}}` is substituted by render(). */
    intro: string;
    noData: string;
    cta: string;
    sectionProjects: string;
    sectionPortfolios: string;
    sectionAssignees: string;
    sectionRecentPrs: string;
    sectionInsights: string;
    sectionStalePrs: string;
    /** Known column headers. Data-derived summary keys are not translatable. */
    columns: {
      project: string;
      portfolio: string;
      status: string;
      deploys: string;
      changeFailureRate: string;
      leadTime: string;
      rework: string;
      stuck: string;
      done: string;
      open: string;
      aiSpend: string;
      okrProgress: string;
      blocked: string;
      assignee: string;
      kind: string;
      completed: string;
      title: string;
      repo: string;
      age: string;
    };
  };
  /**
   * Weekly "what's new" digest (LIFECYCLE — product_updates category). Like the
   * report digest, only the CHROME is translated: the release-note titles/bodies
   * are operator-authored marketing data and go out as written.
   */
  releaseDigest: {
    subject: string;
    /** `{{Count}}` is substituted by fill() (server-controlled). */
    intro: string;
    cta: string;
    outro: string;
    /** Badge labels, keyed by `release_notes.category`. */
    categories: {
      new: string;
      improvement: string;
      fix: string;
    };
  };
  /**
   * The "here is your personal link" family — a named-recipient form and a
   * signature/acknowledgement request, at invitation and at reminder.
   *
   * NO MARKUP in any of these: `shareInvitationMailer` escapes the composed
   * sentence wholesale so a recipient-supplied title cannot inject HTML, which
   * means a `<strong>` written here would print as text.
   *
   * The act is a SEPARATE KEY rather than a `{{Verb}}` placeholder. "sign" and
   * "acknowledge" do not inflect alike in any of the four non-English locales —
   * and the English reminder used a `${verb}d` past tense, which is not a thing
   * a translator can be handed at all.
   */
  shareInvitation: {
    /** The trailer under every one of these. */
    personalLink: string;
    openForm: string;
    reviewAndSign: string;
    reviewAndAcknowledge: string;
    /** `{{Title}}` is substituted by the composer. */
    reminderSubject: string;
    formInvitationBody: string;
    signInvitationBody: string;
    acknowledgeInvitationBody: string;
    formReminderBody: string;
    signReminderBody: string;
    acknowledgeReminderBody: string;
    /** `{{Date}}` is substituted by the composer (ISO yyyy-mm-dd). */
    formClosesNote: string;
    requestExpiresNote: string;
    /**
     * The receivables family. An invoice and a collections chase ride the same
     * transport as a form or a signature request — one named recipient, one
     * personal link, one act — so they belong to this copy family rather than to
     * a second one that would drift from it.
     *
     * `{{Amount}}` arrives ALREADY FORMATTED, by `Intl.NumberFormat` in the
     * recipient's locale. Where a currency symbol sits relative to its number is
     * a locale decision the number formatter already makes correctly; re-deriving
     * it from a catalog string would be a second, worse answer to it.
     */
    payInvoice: string;
    viewInvoice: string;
    /** `{{Reference}}`. */
    invoiceSubject: string;
    /** `{{Reference}}`, `{{Amount}}`, `{{Date}}`. */
    invoiceIssuedBody: string;
    /** `{{Amount}}`, `{{Reference}}`. */
    invoiceChaseBody: string;
    /** `{{Amount}}`, `{{Reference}}`, `{{Date}}` — the chase for one already due. */
    invoiceOverdueChaseBody: string;
    /** `{{Date}}`. */
    invoiceDueNote: string;
  };
}

const en: EmailCopy = {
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

const zh: EmailCopy = {
  common: {
    greeting: '{{RecipientName}}，您好：',
    greetingAnonymous: '您好：',
    footerRights: '&copy; {{Year}} Builderforce。保留所有权利。',
    supportLine: '入门时需要帮助吗？直接回复这封邮件即可——会有真人阅读。',
    unsubscribeLine: '您收到此邮件是因为您拥有 Builderforce 账户。',
    unsubscribeLabel: '退订',
  },
  magicLink: {
    subject: '您的 Builderforce 登录链接',
    intro: '点击下方按钮登录您的 Builderforce 账户。该链接将在 <strong>15 分钟</strong>后失效，且只能使用一次。',
    cta: '登录 Builderforce',
    ignoreNote: '如果这不是您本人的操作，可以放心忽略这封邮件——链接会自动失效。',
  },
  verificationCode: {
    subject: '您的 Builderforce 验证码：{{Code}}',
    intro: '欢迎使用 Builderforce！请输入以下验证码以确认您的邮箱地址并激活账户：',
    expiry: '该验证码将在 <strong>15 分钟</strong>后失效。',
    ignoreNote: '如果您没有注册过 Builderforce 账户，可以放心忽略这封邮件——没有此验证码不会激活任何账户。',
  },
  welcome: {
    subject: '欢迎加入 Builderforce',
    intro: '欢迎使用 Builderforce——您的账户已开通。',
    roleUnknownBody: 'Builderforce 为您提供一支 AI 团队，与您的团队并肩规划、编码、评审并交付——'
      + '也可以帮您对接正在招聘这类工作的团队。',
    roleUnknownPrompt: '登录后选择您的使用方式，我们会为您指出合适的第一步。',
    roleUnknownCta: '立即开始',
  },
  accountTypeSelected: {
    subjectStandard: '您的 Builderforce 工作区已就绪',
    subjectFreelancer: '您已设置为在 Builderforce 上寻找工作',
    introStandard: '您的账户已设置为<strong>构建</strong>模式——包含项目、看板和 AI 团队。',
    introFreelancer: '您的账户已设置为<strong>受雇</strong>档案——用于寻找工作机会。',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce 为您提供一支 AI 团队，与您的团队并肩规划、编码、评审并交付。'
        + '建议先做这三件事：',
      steps: [
        { label: '创建项目', detail: '并关联您希望处理的代码仓库。' },
        { label: '雇佣智能体', detail: '从团队中选择，然后在看板上为它分配工单。' },
        { label: '邀请团队成员', detail: '让所有人共享同一个看板、智能体和上下文。' },
      ],
      ctaLabel: '打开控制台',
    },
    freelancer: {
      headline: '您的账户已设置为寻找工作。各团队会按技能和可用时间在人才库中搜索，'
        + '因此这三件事能让您脱颖而出：',
      steps: [
        { label: '完善个人档案', detail: '技能、费率和可用时间——这正是团队匹配的依据。' },
        { label: '发布档案', detail: '未发布的档案为私密状态，不会出现在搜索结果中。' },
        { label: '浏览开放职位', detail: '并为合适的机会主动申请。' },
      ],
      ctaLabel: '完善个人档案',
    },
  },
  adminReset: {
    subject: '您的 Builderforce 账户访问权限已重置',
    body: '管理员已重置您的 Builderforce 账户（<strong>{{Email}}</strong>）的访问权限。',
    instructions: '点击下方按钮登录。登录后，您可以在<strong>设置 → 账户</strong>中修改密码。'
      + '该链接将在 <strong>24 小时</strong>后失效。',
    cta: '登录 Builderforce',
    note: '如果这不在您的预期之内，请联系您的管理员或与支持团队取得联系。',
  },
  workspaceInvite: {
    subject: '{{InviterName}} 邀请您加入 Builderforce 上的 {{WorkspaceName}}',
    body: '<strong>{{InviterName}}</strong> 邀请您以<strong>{{Role}}</strong>的身份加入 Builderforce 上的'
      + '<strong>{{WorkspaceName}}</strong> 工作区。',
    pitch: 'Builderforce.ai 是您的 AI 智能体团队——构建、训练并治理能够交付代码、运行工作流并连接系统的 AI 智能体。',
    cta: '接受邀请',
    note: '使用此邮箱地址（{{Email}}）注册，您将自动加入 {{WorkspaceName}}。'
      + '如果这不在您的预期之内，可以忽略这封邮件。',
  },
  chatInvite: {
    subject: '{{InviterName}} 邀请您参与 Builderforce 上的一场对话',
    body: '<strong>{{InviterName}}</strong> 邀请您协作参与 Builderforce 中的对话'
      + '<strong>{{ChatTitle}}</strong>。',
    pitch: '打开 Builderforce 即可加入讨论、分享想法，并与团队及其 AI 智能体协同工作。',
    cta: '打开对话',
    note: '使用此邮箱地址（{{Email}}）登录即可加入。如果这不在您的预期之内，可以忽略这封邮件。',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} 邀请您加入 Builderforce 画布',
    body: '<strong>{{InviterName}}</strong> 邀请您以 <strong>{{Role}}</strong> 身份协作画布'
      + '<strong>{{SessionTitle}}</strong>。',
    pitch: '打开共享画布，与团队及其 AI 智能体在同一个实时会话中共同创建。',
    cta: '打开画布',
    note: '请使用此邮箱地址（{{Email}}）加入。邀请将于 {{ExpiresAt}} 到期。如果这不在您的预期之内，可以忽略这封邮件。',
  },
  llmHealth: {
    intro: '每日 LLM 供应商健康探测检测到 {{Count}} 家供应商的状态发生变化。',
    runAt: '运行时间：{{Timestamp}}',
    columnVendor: '供应商',
    columnStatus: '状态',
    columnModels: '模型',
    okOfProbed: '{{Ok}} / {{Probed}} 正常',
    failedModels: '失败的模型：',
    reviewLine: '查看各模型的详细情况：',
  },
  byoCredential: {
    subject: '需要处理：您的 {{Providers}} 连接已失效',
    intro: '我们的每日检查发现，您工作区中有 <strong>{{Count}}</strong> 个已连接的模型服务商已无法正常工作。',
    impact: '在修复之前，本应在您自己账户上运行的任务会退回到其他模型，或者根本无法运行。',
    checkedAt: '检查时间：{{Timestamp}}',
    columnProvider: '服务商',
    columnObserved: '检测到的问题',
    columnAction: '处理方式',
    remedyRejected: '凭据被拒绝。请重新连接该账户或粘贴新的 API 密钥。',
    remedyNotEntitled: '账户已登录，但其套餐不包含该模型能力。请升级套餐或改连其他账户。',
    remedyCapacity: '凭据本身没有问题，但账户额度已用尽。请充值或提高消费上限——无需重新连接。',
    remedyUnresolved: '存储的凭据完全无法使用（已吊销、已过期，或保存在其他工作区）。请在此重新连接。',
    cta: '前往「设置 → 集成」修复',
    quietNote: '我们仅在服务商首次出现故障时发送邮件——在其恢复并再次出现故障之前，您不会重复收到此提醒。',
  },
  storageCap: {
    subject80: '您的 Builderforce 工作区已使用 {{Percent}}% 的存储空间',
    subject100: '您的 Builderforce 工作区已达到存储上限',
    intro80: '您的工作区已使用其数据存储额度的 <strong>{{Percent}}%</strong>。',
    intro100: '您的工作区已达到数据存储额度，因此新的聊天、画布编辑、上传及其他新增内容已暂停。',
    usage: '已使用 {{Used}}，总额度 {{Cap}}。',
    impact100: '您仍然可以查看、导出和删除任何内容。删除旧的聊天或画布会立即释放空间，您也可以升级套餐以获得更多空间。',
    cta: '管理存储与套餐',
    note: '您收到此邮件是因为您是该工作区的所有者。每个阈值我们每月最多发送一次。',
  },
  creditCap: {
    subject80: '您的 Builderforce 工作区已使用 {{Percent}}% 的 AI 积分',
    subject100: '您的 Builderforce 工作区 AI 积分已用完',
    intro80: '您的工作区已使用本月 AI 积分的 <strong>{{Percent}}%</strong>。',
    intro100: '您的工作区已用完全部 AI 积分，付费模型已暂停。Auto 仍可继续使用。',
    usage: '本月额度 {{Allowance}} 积分，剩余 {{Remaining}} 积分。',
    impact100: '购买积分包或升级套餐即可立即继续使用付费模型。每月额度会在下一个计费周期开始时重置。',
    cta: '购买积分或升级',
    note: '您收到此邮件是因为您是该工作区的所有者。每个阈值每月最多发送一次。',
  },
  planChange: {
    subject: '您的 Builderforce {{Plan}} 套餐将于 {{Date}} 调整',
    intro: '我们正在为 <strong>{{Plan}}</strong> 套餐引入新的额度模式，并降低价格。',
    schedule: '在 <strong>{{Date}}</strong> 下次续订之前，您当前的额度保持不变。从该日期起，您的订阅将切换为新价格，并适用新的套餐额度。',
    nothingToDo: '您无需任何操作。价格调整会在续订时自动生效，不按比例计费，也不会产生额外费用。',
    managedAgentHost: '您的 Managed AgentHost 附加服务也将在其下次续订时切换为新的更低价格，不按比例计费。',
    cta: '查看新的套餐详情',
    note: '您收到此邮件是因为您拥有一个付费工作区。这是一封关于您订阅的一次性通知。',
  },
  apiWallet: {
    statementSubject: '您的 Builderforce API {{Month}} 月度对账单',
    statementIntro: '以下是您的 API 余额在 <strong>{{Month}}</strong> 的变动情况。',
    opening: '期初余额',
    topUps: '充值',
    refunds: '退款与拒付',
    closing: '期末余额',
    reasonTokens: '模型用量',
    reasonRequestFee: '请求费用',
    reasonByoServiceFee: '自带密钥服务费',
    reasonSavingsShare: '路由节省分成',
    reasonOther: '其他费用',
    statementCta: '打开账单',
    statementNote: '您收到此邮件是因为您是该工作区的所有者。我们每月发送一次。',
    declinedSubject: '您的 Builderforce API 自动充值被拒绝',
    declinedIntro: '我们尝试为您的 API 余额自动充值 <strong>{{Amount}}</strong>，但银行卡被拒绝，因此自动充值已关闭。',
    declinedImpact: '余额降至零时 API 调用将停止。请充值或更新银行卡，然后重新开启自动充值。',
    declinedCta: '打开账单',
    declinedNote: '您收到此邮件是因为您是该工作区的所有者。',
  },
  report: {
    intro: '您的定期<strong>{{ReportType}}</strong>报告已生成。',
    noData: '本期没有数据。',
    cta: '在 Builderforce 中打开',
    sectionProjects: '项目',
    sectionPortfolios: '项目组合',
    sectionAssignees: '按负责人',
    sectionRecentPrs: '最近的 PR',
    sectionInsights: '洞察',
    sectionStalePrs: '停滞的 PR',
    columns: {
      project: '项目',
      portfolio: '项目组合',
      status: '状态',
      deploys: '部署次数',
      changeFailureRate: '变更失败率 %',
      leadTime: '前置时间（小时）',
      rework: '返工率 %',
      stuck: '停滞',
      done: '已完成',
      open: '进行中',
      aiSpend: 'AI 支出（美元）',
      okrProgress: 'OKR 进度 %',
      blocked: '受阻',
      assignee: '负责人',
      kind: '类型',
      completed: '已完成',
      title: '标题',
      repo: '仓库',
      age: '存在时长（小时）',
    },
  },
  releaseDigest: {
    subject: 'Builderforce 本周新功能',
    intro: '以下是自上次更新以来发布的内容——{{Count}} 项您的团队今天就能使用的新功能。',
    cta: '查看新功能',
    outro: '您收到产品更新邮件是因为您拥有 Builderforce 账户。可在“设置 → 邮件”中管理您接收的邮件。',
    categories: {
      new: '新功能',
      improvement: '改进',
      fix: '修复',
    },
  },
  shareInvitation: {
    personalLink: '此链接仅供您本人使用，请勿转发——持有链接的人可以代替您作答。',
    openForm: '打开表单',
    reviewAndSign: '查看并签署',
    reviewAndAcknowledge: '查看并确认',
    reminderSubject: '提醒：{{Title}}',
    formInvitationBody: '有人邀请您填写《{{Title}}》。',
    signInvitationBody: '有人邀请您签署《{{Title}}》。',
    acknowledgeInvitationBody: '有人邀请您确认《{{Title}}》。',
    formReminderBody: '您尚未填写《{{Title}}》。新的链接如下，它将取代此前发送给您的链接。',
    signReminderBody: '您尚未签署《{{Title}}》。新的链接如下，它将取代此前发送给您的链接。',
    acknowledgeReminderBody: '您尚未确认《{{Title}}》。新的链接如下，它将取代此前发送给您的链接。',
    formClosesNote: '此表单将于 {{Date}} 关闭。',
    requestExpiresNote: '此请求将于 {{Date}} 到期。',
    payInvoice: '查看并付款',
    viewInvoice: '查看发票',
    invoiceSubject: '发票 {{Reference}}',
    invoiceIssuedBody: '发票 {{Reference}}（金额 {{Amount}}）已开具，付款截止日为 {{Date}}。',
    invoiceChaseBody: '发票 {{Reference}} 尚有 {{Amount}} 未结清。',
    invoiceOverdueChaseBody: '发票 {{Reference}} 尚有 {{Amount}} 未结清，该款项已于 {{Date}} 到期。',
    invoiceDueNote: '到期日：{{Date}}。',
  },
};

const es: EmailCopy = {
  common: {
    greeting: 'Hola {{RecipientName}}:',
    greetingAnonymous: 'Hola:',
    footerRights: '&copy; {{Year}} Builderforce. Todos los derechos reservados.',
    supportLine: '¿Necesitas ayuda para empezar? Responde a este correo — lo lee una persona.',
    unsubscribeLine: 'Recibes este mensaje porque tienes una cuenta de Builderforce.',
    unsubscribeLabel: 'Darse de baja',
  },
  magicLink: {
    subject: 'Tu enlace de acceso a Builderforce',
    intro: 'Haz clic en el botón para iniciar sesión en tu cuenta de Builderforce. Este enlace '
      + 'caduca en <strong>15 minutos</strong> y solo puede usarse una vez.',
    cta: 'Iniciar sesión en Builderforce',
    ignoreNote: 'Si no has solicitado esto, puedes ignorar este correo sin problema — el enlace '
      + 'caducará por sí solo.',
  },
  verificationCode: {
    subject: 'Tu código de verificación de Builderforce: {{Code}}',
    intro: '¡Te damos la bienvenida a Builderforce! Introduce este código para confirmar tu '
      + 'dirección de correo y activar tu cuenta:',
    expiry: 'Este código caduca en <strong>15 minutos</strong>.',
    ignoreNote: 'Si no has creado una cuenta de Builderforce, puedes ignorar este correo sin '
      + 'problema — no se activará ninguna cuenta sin este código.',
  },
  welcome: {
    subject: 'Te damos la bienvenida a Builderforce',
    intro: 'Te damos la bienvenida a Builderforce: tu cuenta ya está activa.',
    roleUnknownBody: 'Builderforce te da una plantilla de IA que planifica, programa, revisa y '
      + 'entrega junto a tu equipo, o te conecta con equipos que contratan para ese trabajo.',
    roleUnknownPrompt: 'Elige cómo quieres usarlo al iniciar sesión y te indicaremos los primeros '
      + 'pasos adecuados.',
    roleUnknownCta: 'Empezar',
  },
  accountTypeSelected: {
    subjectStandard: 'Tu espacio de trabajo de Builderforce está listo',
    subjectFreelancer: 'Ya puedes buscar trabajo en Builderforce',
    introStandard: 'Tu cuenta está configurada para <strong>Construir</strong>: proyectos, tableros '
      + 'y una plantilla de IA.',
    introFreelancer: 'Tu cuenta está configurada como perfil <strong>Contratado</strong>, para '
      + 'buscar trabajo.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce te da una plantilla de IA que planifica, programa, revisa y entrega '
        + 'junto a tu equipo. Tres cosas que conviene hacer primero:',
      steps: [
        { label: 'Crea un proyecto', detail: 'y conecta el repositorio en el que quieres trabajar.' },
        { label: 'Contrata un agente', detail: 'de la plantilla y asígnale un ticket en tu tablero.' },
        { label: 'Invita a tu equipo', detail: 'para que todos compartan el mismo tablero, agentes y contexto.' },
      ],
      ctaLabel: 'Abrir tu panel',
    },
    freelancer: {
      headline: 'Tu cuenta está configurada para buscar trabajo. Los equipos buscan en esta bolsa '
        + 'de talento por habilidades y disponibilidad, así que tres cosas te ponen delante de ellos:',
      steps: [
        { label: 'Completa tu perfil', detail: 'habilidades, tarifa y disponibilidad: es lo que los equipos comparan.' },
        { label: 'Publícalo', detail: 'un perfil sin publicar es privado y no aparecerá en las búsquedas.' },
        { label: 'Explora los encargos abiertos', detail: 'y preséntate a los que encajen contigo.' },
      ],
      ctaLabel: 'Completar tu perfil',
    },
  },
  adminReset: {
    subject: 'Se ha restablecido el acceso a tu cuenta de Builderforce',
    body: 'Un administrador ha restablecido el acceso a tu cuenta de Builderforce '
      + '(<strong>{{Email}}</strong>).',
    instructions: 'Haz clic en el botón para iniciar sesión. Una vez dentro, puedes cambiar tu '
      + 'contraseña en <strong>Ajustes → Cuenta</strong>. Este enlace caduca en <strong>24 horas</strong>.',
    cta: 'Iniciar sesión en Builderforce',
    note: 'Si no esperabas esto, ponte en contacto con tu administrador o escribe a soporte.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} te ha invitado a {{WorkspaceName}} en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a unirte al espacio de trabajo '
      + '<strong>{{WorkspaceName}}</strong> en Builderforce como <strong>{{Role}}</strong>.',
    pitch: 'Builderforce.ai es tu plantilla de agentes de IA: crea, entrena y gobierna agentes que '
      + 'entregan código, ejecutan flujos de trabajo y conectan tus sistemas.',
    cta: 'Aceptar la invitación',
    note: 'Regístrate con esta dirección de correo ({{Email}}) y te unirás a {{WorkspaceName}} '
      + 'automáticamente. Si no esperabas esto, puedes ignorar este correo.',
  },
  chatInvite: {
    subject: '{{InviterName}} te ha invitado a un chat en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a colaborar en el chat '
      + '<strong>{{ChatTitle}}</strong> de Builderforce.',
    pitch: 'Abre Builderforce para unirte a la conversación, compartir ideas y trabajar junto al '
      + 'equipo y sus agentes de IA.',
    cta: 'Abrir el chat',
    note: 'Inicia sesión con esta dirección de correo ({{Email}}) para unirte. Si no esperabas '
      + 'esto, puedes ignorar este correo.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} te ha invitado a un Canvas en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a colaborar en el Canvas '
      + '<strong>{{SessionTitle}}</strong> como <strong>{{Role}}</strong>.',
    pitch: 'Abre el Canvas compartido para crear con el equipo y sus agentes de IA en una sesión en vivo.',
    cta: 'Abrir el Canvas',
    note: 'Usa esta dirección de correo ({{Email}}) para unirte. La invitación vence el {{ExpiresAt}}. '
      + 'Si no esperabas esto, puedes ignorar este correo.',
  },
  llmHealth: {
    intro: 'La sonda diaria de estado de proveedores LLM ha detectado cambios en {{Count}} proveedores.',
    runAt: 'Ejecutado a las {{Timestamp}}',
    columnVendor: 'Proveedor',
    columnStatus: 'Estado',
    columnModels: 'Modelos',
    okOfProbed: '{{Ok}} / {{Probed}} correctos',
    failedModels: 'modelos fallidos:',
    reviewLine: 'Consulta el desglose por modelo en',
  },
  byoCredential: {
    subject: 'Acción necesaria: tu conexión con {{Providers}} ha dejado de funcionar',
    intro: 'Nuestra comprobación diaria ha detectado <strong>{{Count}}</strong> proveedor(es) de modelos conectados en tu espacio de trabajo que ya no funcionan.',
    impact: 'Hasta que se resuelva, el trabajo que debería ejecutarse en tu propia cuenta recurre a otros modelos, o directamente no se ejecuta.',
    checkedAt: 'Comprobado a las {{Timestamp}}',
    columnProvider: 'Proveedor',
    columnObserved: 'Qué hemos detectado',
    columnAction: 'Qué hacer',
    remedyRejected: 'La credencial fue rechazada. Vuelve a conectar esta cuenta o pega una nueva clave de API.',
    remedyNotEntitled: 'La cuenta se autenticó, pero su plan no cubre esta superficie de modelos. Mejora el plan o conecta otra cuenta.',
    remedyCapacity: 'La credencial es correcta, pero la cuenta se ha quedado sin saldo. Recarga créditos o sube el límite de gasto: no hace falta reconectar.',
    remedyUnresolved: 'La credencial guardada no se pudo usar en absoluto (revocada, caducada o guardada en otro espacio de trabajo). Vuelve a conectarla aquí.',
    cta: 'Solucionarlo en Ajustes → Integraciones',
    quietNote: 'Solo enviamos un correo la primera vez que un proveedor falla: no volverás a recibir este aviso hasta que se recupere y vuelva a fallar.',
  },
  storageCap: {
    subject80: 'Tu espacio de trabajo de Builderforce está al {{Percent}}% de su capacidad',
    subject100: 'Tu espacio de trabajo de Builderforce ha alcanzado su límite de almacenamiento',
    intro80: 'Tu espacio de trabajo ha usado el <strong>{{Percent}}%</strong> de su cuota de almacenamiento de datos.',
    intro100: 'Tu espacio de trabajo ha alcanzado su cuota de almacenamiento de datos, por lo que los nuevos chats, ediciones de lienzo, subidas y otras incorporaciones están en pausa.',
    usage: 'Usado {{Used}} de {{Cap}}.',
    impact100: 'Aún puedes leer, exportar y eliminar cualquier contenido. Eliminar chats o lienzos antiguos libera espacio al instante, o puedes mejorar tu plan para tener más espacio.',
    cta: 'Gestionar almacenamiento y plan',
    note: 'Recibes este correo porque eres el propietario de este espacio de trabajo. Lo enviamos una vez al mes por cada umbral.',
  },
  creditCap: {
    subject80: 'Tu espacio de trabajo de Builderforce ha usado el {{Percent}}% de sus créditos de IA',
    subject100: 'Tu espacio de trabajo de Builderforce se ha quedado sin créditos de IA',
    intro80: 'Tu espacio de trabajo ha usado el <strong>{{Percent}}%</strong> de los créditos de IA de este mes.',
    intro100: 'Tu espacio de trabajo ha usado todos sus créditos de IA, así que los modelos de pago están en pausa. Auto sigue funcionando.',
    usage: 'Quedan {{Remaining}} de {{Allowance}} créditos mensuales.',
    impact100: 'Compra un paquete de créditos o mejora tu plan para seguir usando modelos de pago ahora. Tu asignación mensual se renueva al empezar el siguiente periodo de facturación.',
    cta: 'Comprar créditos o mejorar el plan',
    note: 'Recibes este correo porque eres propietario de este espacio de trabajo. Lo enviamos una vez al mes en cada umbral.',
  },
  planChange: {
    subject: 'Tu plan {{Plan}} de Builderforce cambia el {{Date}}',
    intro: 'Estamos actualizando el plan <strong>{{Plan}}</strong> con un nuevo modelo de asignación y un precio más bajo.',
    schedule: 'Tus límites actuales siguen vigentes hasta tu próxima renovación el <strong>{{Date}}</strong>. Desde esa fecha tu suscripción pasa al nuevo precio y se aplican los nuevos límites del plan.',
    nothingToDo: 'No tienes que hacer nada. El cambio de precio se aplica automáticamente en la renovación, sin prorrateo y sin cargos adicionales.',
    managedAgentHost: 'Tu complemento Managed AgentHost también pasa a su nuevo precio, más bajo, en su próxima renovación, sin prorrateo.',
    cta: 'Ver los detalles del nuevo plan',
    note: 'Recibes este correo porque eres propietario de un espacio de trabajo de pago. Es un aviso único sobre tu suscripción.',
  },
  apiWallet: {
    statementSubject: 'Tu extracto de la API de Builderforce de {{Month}}',
    statementIntro: 'Esto es lo que se movió en tu saldo de la API en <strong>{{Month}}</strong>.',
    opening: 'Saldo inicial',
    topUps: 'Recargas',
    refunds: 'Reembolsos y contracargos',
    closing: 'Saldo final',
    reasonTokens: 'Uso de modelos',
    reasonRequestFee: 'Tarifas por solicitud',
    reasonByoServiceFee: 'Tarifa de servicio con clave propia',
    reasonSavingsShare: 'Participación en el ahorro del enrutador',
    reasonOther: 'Otros cargos',
    statementCta: 'Abrir facturación',
    statementNote: 'Recibes este correo porque eres el propietario de este espacio de trabajo. Lo enviamos una vez al mes.',
    declinedSubject: 'Se rechazó la recarga automática de tu API de Builderforce',
    declinedIntro: 'Intentamos recargar tu saldo de la API con <strong>{{Amount}}</strong> y la tarjeta fue rechazada, por lo que la recarga automática se ha desactivado.',
    declinedImpact: 'Las llamadas a la API se detienen cuando el saldo llega a cero. Recarga el saldo o actualiza tu tarjeta y vuelve a activar la recarga automática.',
    declinedCta: 'Abrir facturación',
    declinedNote: 'Recibes este correo porque eres el propietario de este espacio de trabajo.',
  },
  report: {
    intro: 'Tu informe programado de <strong>{{ReportType}}</strong> está listo.',
    noData: 'No hay datos para este periodo.',
    cta: 'Abrir en Builderforce',
    sectionProjects: 'Proyectos',
    sectionPortfolios: 'Carteras',
    sectionAssignees: 'Por responsable',
    sectionRecentPrs: 'PR recientes',
    sectionInsights: 'Conclusiones',
    sectionStalePrs: 'PR estancados',
    columns: {
      project: 'Proyecto',
      portfolio: 'Cartera',
      status: 'Estado',
      deploys: 'Despliegues',
      changeFailureRate: '% fallos de cambio',
      leadTime: 'Entrega (h)',
      rework: '% retrabajo',
      stuck: 'Atascados',
      done: 'Hechos',
      open: 'Abiertos',
      aiSpend: 'Gasto IA ($)',
      okrProgress: '% OKR',
      blocked: 'Bloqueados',
      assignee: 'Responsable',
      kind: 'Tipo',
      completed: 'Completados',
      title: 'Título',
      repo: 'Repositorio',
      age: 'Antigüedad (h)',
    },
  },
  releaseDigest: {
    subject: 'Novedades de Builderforce esta semana',
    intro: 'Esto es lo que hemos lanzado desde tu última actualización: {{Count}} novedades que tu equipo puede usar hoy.',
    cta: 'Ver las novedades',
    outro: 'Recibes actualizaciones de producto porque tienes una cuenta de Builderforce. '
      + 'Gestiona qué correos recibes en Configuración → Correo.',
    categories: {
      new: 'Nuevo',
      improvement: 'Mejorado',
      fix: 'Corregido',
    },
  },
  shareInvitation: {
    personalLink: 'Este enlace es personal. No lo reenvíes: quien lo tenga puede responder en tu nombre.',
    openForm: 'Abrir el formulario',
    reviewAndSign: 'Revisar y firmar',
    reviewAndAcknowledge: 'Revisar y confirmar',
    reminderSubject: 'Recordatorio: {{Title}}',
    formInvitationBody: 'Te han pedido que respondas «{{Title}}».',
    signInvitationBody: 'Te han pedido que firmes «{{Title}}».',
    acknowledgeInvitationBody: 'Te han pedido que confirmes «{{Title}}».',
    formReminderBody: 'Todavía no has respondido «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    signReminderBody: 'Todavía no has firmado «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    acknowledgeReminderBody: 'Todavía no has confirmado «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    formClosesNote: 'Este formulario se cierra el {{Date}}.',
    requestExpiresNote: 'Esta solicitud caduca el {{Date}}.',
    payInvoice: 'Ver y pagar',
    viewInvoice: 'Ver la factura',
    invoiceSubject: 'Factura {{Reference}}',
    invoiceIssuedBody: 'La factura {{Reference}} por {{Amount}} está lista. El pago vence el {{Date}}.',
    invoiceChaseBody: 'Quedan {{Amount}} pendientes en la factura {{Reference}}.',
    invoiceOverdueChaseBody: 'Quedan {{Amount}} pendientes en la factura {{Reference}}, que vencía el {{Date}}.',
    invoiceDueNote: 'Vence el {{Date}}.',
  },
};

const fr: EmailCopy = {
  common: {
    greeting: 'Bonjour {{RecipientName}},',
    greetingAnonymous: 'Bonjour,',
    footerRights: '&copy; {{Year}} Builderforce. Tous droits réservés.',
    supportLine: 'Besoin d’aide pour démarrer ? Répondez simplement à cet e-mail — un humain le lit.',
    unsubscribeLine: 'Vous recevez ce message parce que vous avez un compte Builderforce.',
    unsubscribeLabel: 'Se désabonner',
  },
  magicLink: {
    subject: 'Votre lien de connexion Builderforce',
    intro: 'Cliquez sur le bouton ci-dessous pour vous connecter à votre compte Builderforce. Ce '
      + 'lien expire dans <strong>15 minutes</strong> et ne peut être utilisé qu’une seule fois.',
    cta: 'Se connecter à Builderforce',
    ignoreNote: 'Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet '
      + 'e-mail sans risque — le lien expirera de lui-même.',
  },
  verificationCode: {
    subject: 'Votre code de vérification Builderforce : {{Code}}',
    intro: 'Bienvenue sur Builderforce ! Saisissez ce code pour confirmer votre adresse e-mail et '
      + 'activer votre compte :',
    expiry: 'Ce code expire dans <strong>15 minutes</strong>.',
    ignoreNote: 'Si vous n’avez pas créé de compte Builderforce, vous pouvez ignorer cet e-mail '
      + 'sans risque — aucun compte ne sera activé sans ce code.',
  },
  welcome: {
    subject: 'Bienvenue sur Builderforce',
    intro: 'Bienvenue sur Builderforce — votre compte est actif.',
    roleUnknownBody: 'Builderforce vous donne une équipe d’IA qui planifie, code, relit et livre '
      + 'aux côtés de votre équipe — ou vous met en relation avec des équipes qui recrutent pour ce travail.',
    roleUnknownPrompt: 'Choisissez comment vous souhaitez l’utiliser lors de votre connexion et '
      + 'nous vous indiquerons les premières étapes adaptées.',
    roleUnknownCta: 'Commencer',
  },
  accountTypeSelected: {
    subjectStandard: 'Votre espace de travail Builderforce est prêt',
    subjectFreelancer: 'Vous êtes prêt à trouver des missions sur Builderforce',
    introStandard: 'Votre compte est configuré pour <strong>Construire</strong> — projets, tableaux '
      + 'et une équipe d’IA.',
    introFreelancer: 'Votre compte est configuré en profil <strong>Recruté</strong> — pour trouver '
      + 'des missions.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce vous donne une équipe d’IA qui planifie, code, relit et livre aux '
        + 'côtés de votre équipe. Trois choses à faire en priorité :',
      steps: [
        { label: 'Créez un projet', detail: 'et connectez le dépôt sur lequel vous voulez travailler.' },
        { label: 'Recrutez un agent', detail: 'dans l’équipe, puis attribuez-lui un ticket sur votre tableau.' },
        { label: 'Invitez votre équipe', detail: 'pour que tout le monde partage le même tableau, les mêmes agents et le même contexte.' },
      ],
      ctaLabel: 'Ouvrir votre tableau de bord',
    },
    freelancer: {
      headline: 'Votre compte est configuré pour trouver des missions. Les équipes parcourent ce '
        + 'vivier de talents par compétence et disponibilité : trois choses vous mettent en avant.',
      steps: [
        { label: 'Complétez votre profil', detail: 'compétences, tarif et disponibilité — c’est ce sur quoi les équipes se basent.' },
        { label: 'Publiez-le', detail: 'un profil non publié reste privé et n’apparaîtra pas dans les recherches.' },
        { label: 'Parcourez les missions ouvertes', detail: 'et proposez-vous pour celles qui vous correspondent.' },
      ],
      ctaLabel: 'Compléter votre profil',
    },
  },
  adminReset: {
    subject: 'L’accès à votre compte Builderforce a été réinitialisé',
    body: 'Un administrateur a réinitialisé l’accès à votre compte Builderforce '
      + '(<strong>{{Email}}</strong>).',
    instructions: 'Cliquez sur le bouton ci-dessous pour vous connecter. Une fois connecté, vous '
      + 'pouvez modifier votre mot de passe depuis <strong>Paramètres → Compte</strong>. Ce lien '
      + 'expire dans <strong>24 heures</strong>.',
    cta: 'Se connecter à Builderforce',
    note: 'Si vous ne vous y attendiez pas, contactez votre administrateur ou le support.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} vous a invité à rejoindre {{WorkspaceName}} sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à rejoindre l’espace de travail '
      + '<strong>{{WorkspaceName}}</strong> sur Builderforce en tant que <strong>{{Role}}</strong>.',
    pitch: 'Builderforce.ai est votre équipe d’agents IA — créez, entraînez et gouvernez des '
      + 'agents qui livrent du code, exécutent des workflows et connectent vos systèmes.',
    cta: 'Accepter l’invitation',
    note: 'Inscrivez-vous avec cette adresse e-mail ({{Email}}) et vous rejoindrez '
      + '{{WorkspaceName}} automatiquement. Si vous ne vous y attendiez pas, ignorez cet e-mail.',
  },
  chatInvite: {
    subject: '{{InviterName}} vous a invité à une conversation sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à collaborer sur la conversation '
      + '<strong>{{ChatTitle}}</strong> dans Builderforce.',
    pitch: 'Ouvrez Builderforce pour rejoindre la conversation, partager vos idées et travailler '
      + 'avec l’équipe et ses agents IA.',
    cta: 'Ouvrir la conversation',
    note: 'Connectez-vous avec cette adresse e-mail ({{Email}}) pour participer. Si vous ne vous y '
      + 'attendiez pas, vous pouvez ignorer cet e-mail.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} vous a invité à un Canvas sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à collaborer sur le Canvas '
      + '<strong>{{SessionTitle}}</strong> avec le rôle <strong>{{Role}}</strong>.',
    pitch: 'Ouvrez le Canvas partagé pour créer avec l’équipe et ses agents IA dans une session en direct.',
    cta: 'Ouvrir le Canvas',
    note: 'Utilisez cette adresse e-mail ({{Email}}) pour participer. L’invitation expire le {{ExpiresAt}}. '
      + 'Si vous ne vous y attendiez pas, vous pouvez ignorer cet e-mail.',
  },
  llmHealth: {
    intro: 'La sonde quotidienne de santé des fournisseurs LLM a détecté des changements de statut '
      + 'pour {{Count}} fournisseurs.',
    runAt: 'Exécutée à {{Timestamp}}',
    columnVendor: 'Fournisseur',
    columnStatus: 'Statut',
    columnModels: 'Modèles',
    okOfProbed: '{{Ok}} / {{Probed}} OK',
    failedModels: 'modèles en échec :',
    reviewLine: 'Consultez le détail par modèle sur',
  },
  byoCredential: {
    subject: 'Action requise : votre connexion {{Providers}} ne fonctionne plus',
    intro: 'Notre vérification quotidienne a détecté <strong>{{Count}}</strong> fournisseur(s) de modèles connecté(s) dans votre espace de travail qui ne fonctionnent plus.',
    impact: 'Tant que ce n’est pas corrigé, les tâches qui devraient s’exécuter sur votre propre compte basculent vers d’autres modèles, voire ne s’exécutent pas du tout.',
    checkedAt: 'Vérifié à {{Timestamp}}',
    columnProvider: 'Fournisseur',
    columnObserved: 'Ce que nous avons constaté',
    columnAction: 'Que faire',
    remedyRejected: 'L’identifiant a été refusé. Reconnectez ce compte ou collez une nouvelle clé d’API.',
    remedyNotEntitled: 'Le compte s’est authentifié, mais son offre ne couvre pas cette famille de modèles. Passez à une offre supérieure ou connectez un autre compte.',
    remedyCapacity: 'L’identifiant est valide, mais le compte n’a plus de budget. Rechargez des crédits ou relevez la limite de dépense — inutile de reconnecter.',
    remedyUnresolved: 'L’identifiant enregistré n’a pas pu être utilisé du tout (révoqué, expiré ou enregistré dans un autre espace de travail). Reconnectez-le ici.',
    cta: 'Corriger dans Paramètres → Intégrations',
    quietNote: 'Nous n’envoyons un e-mail qu’à la première défaillance d’un fournisseur : vous ne le recevrez plus tant qu’il n’aura pas été rétabli puis de nouveau défaillant.',
  },
  storageCap: {
    subject80: 'Votre espace de travail Builderforce est plein à {{Percent}} %',
    subject100: 'Votre espace de travail Builderforce a atteint sa limite de stockage',
    intro80: 'Votre espace de travail a utilisé <strong>{{Percent}} %</strong> de son quota de stockage de données.',
    intro100: 'Votre espace de travail a atteint son quota de stockage de données : les nouvelles conversations, modifications de canevas, imports et autres ajouts sont suspendus.',
    usage: '{{Used}} utilisés sur {{Cap}}.',
    impact100: 'Vous pouvez toujours tout consulter, exporter et supprimer. Supprimer d\'anciennes conversations ou d\'anciens canevas libère de l\'espace immédiatement, ou vous pouvez passer à une offre supérieure pour plus de place.',
    cta: 'Gérer le stockage et l\'offre',
    note: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail. Nous l\'envoyons une fois par mois pour chaque seuil.',
  },
  creditCap: {
    subject80: 'Votre espace de travail Builderforce a utilisé {{Percent}} % de ses crédits IA',
    subject100: 'Votre espace de travail Builderforce n’a plus de crédits IA',
    intro80: 'Votre espace de travail a utilisé <strong>{{Percent}} %</strong> des crédits IA de ce mois-ci.',
    intro100: 'Votre espace de travail a utilisé tous ses crédits IA : les modèles payants sont en pause. Auto continue de fonctionner.',
    usage: 'Il reste {{Remaining}} crédits sur {{Allowance}} ce mois-ci.',
    impact100: 'Achetez un pack de crédits ou passez à une offre supérieure pour continuer à utiliser les modèles payants dès maintenant. Votre allocation mensuelle se renouvelle au début de la prochaine période de facturation.',
    cta: 'Acheter des crédits ou changer d’offre',
    note: 'Vous recevez ce message car vous êtes propriétaire de cet espace de travail. Nous l’envoyons une fois par mois à chaque seuil.',
  },
  planChange: {
    subject: 'Votre offre {{Plan}} Builderforce change le {{Date}}',
    intro: 'Nous mettons à jour l\'offre <strong>{{Plan}}</strong> avec un nouveau modèle d\'allocation et un prix plus bas.',
    schedule: 'Vos limites actuelles restent en vigueur jusqu\'à votre prochain renouvellement le <strong>{{Date}}</strong>. À partir de cette date, votre abonnement passe au nouveau prix et les nouvelles limites de l\'offre s\'appliquent.',
    nothingToDo: 'Vous n\'avez rien à faire. Le changement de prix s\'applique automatiquement au renouvellement, sans prorata et sans frais supplémentaires.',
    managedAgentHost: 'Votre module Managed AgentHost passe lui aussi à son nouveau prix, plus bas, à son prochain renouvellement, sans prorata.',
    cta: 'Voir les détails de la nouvelle offre',
    note: 'Vous recevez cet e-mail car vous êtes propriétaire d\'un espace de travail payant. Il s\'agit d\'un avis unique concernant votre abonnement.',
  },
  apiWallet: {
    statementSubject: 'Votre relevé de l\'API Builderforce pour {{Month}}',
    statementIntro: 'Voici les mouvements de votre solde API en <strong>{{Month}}</strong>.',
    opening: 'Solde d\'ouverture',
    topUps: 'Recharges',
    refunds: 'Remboursements et rétrofacturations',
    closing: 'Solde de clôture',
    reasonTokens: 'Utilisation des modèles',
    reasonRequestFee: 'Frais par requête',
    reasonByoServiceFee: 'Frais de service avec clé personnelle',
    reasonSavingsShare: 'Part des économies du routeur',
    reasonOther: 'Autres frais',
    statementCta: 'Ouvrir la facturation',
    statementNote: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail. Nous l\'envoyons une fois par mois.',
    declinedSubject: 'Le rechargement automatique de votre API Builderforce a été refusé',
    declinedIntro: 'Nous avons tenté de recharger votre solde API de <strong>{{Amount}}</strong> et la carte a été refusée ; le rechargement automatique est donc désactivé.',
    declinedImpact: 'Les appels API s\'arrêtent lorsque le solde atteint zéro. Rechargez le solde ou mettez à jour votre carte, puis réactivez le rechargement automatique.',
    declinedCta: 'Ouvrir la facturation',
    declinedNote: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail.',
  },
  report: {
    intro: 'Votre rapport programmé <strong>{{ReportType}}</strong> est prêt.',
    noData: 'Aucune donnée pour cette période.',
    cta: 'Ouvrir dans Builderforce',
    sectionProjects: 'Projets',
    sectionPortfolios: 'Portefeuilles',
    sectionAssignees: 'Par responsable',
    sectionRecentPrs: 'PR récentes',
    sectionInsights: 'Enseignements',
    sectionStalePrs: 'PR en attente',
    columns: {
      project: 'Projet',
      portfolio: 'Portefeuille',
      status: 'Statut',
      deploys: 'Déploiements',
      changeFailureRate: '% d’échecs',
      leadTime: 'Délai (h)',
      rework: '% reprise',
      stuck: 'Bloqués',
      done: 'Terminés',
      open: 'Ouverts',
      aiSpend: 'Coût IA ($)',
      okrProgress: '% OKR',
      blocked: 'Bloqués',
      assignee: 'Responsable',
      kind: 'Type',
      completed: 'Terminés',
      title: 'Titre',
      repo: 'Dépôt',
      age: 'Ancienneté (h)',
    },
  },
  releaseDigest: {
    subject: 'Les nouveautés Builderforce de la semaine',
    intro: 'Voici ce qui a été livré depuis votre dernière mise à jour : {{Count}} nouveautés que votre équipe peut utiliser dès aujourd’hui.',
    cta: 'Découvrir les nouveautés',
    outro: 'Vous recevez les actualités produit car vous avez un compte Builderforce. '
      + 'Gérez vos e-mails dans Paramètres → E-mail.',
    categories: {
      new: 'Nouveau',
      improvement: 'Amélioré',
      fix: 'Corrigé',
    },
  },
  shareInvitation: {
    personalLink: 'Ce lien vous est personnel. Ne le transférez pas : quiconque le détient peut répondre à votre place.',
    openForm: 'Ouvrir le formulaire',
    reviewAndSign: 'Consulter et signer',
    reviewAndAcknowledge: 'Consulter et accuser réception',
    reminderSubject: 'Rappel : {{Title}}',
    formInvitationBody: 'Vous êtes invité à répondre au formulaire « {{Title}} ».',
    signInvitationBody: 'Vous êtes invité à signer « {{Title}} ».',
    acknowledgeInvitationBody: 'Vous êtes invité à accuser réception de « {{Title}} ».',
    formReminderBody: 'Vous n’avez pas encore répondu à « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    signReminderBody: 'Vous n’avez pas encore signé « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    acknowledgeReminderBody: 'Vous n’avez pas encore accusé réception de « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    formClosesNote: 'Ce formulaire ferme le {{Date}}.',
    requestExpiresNote: 'Cette demande expire le {{Date}}.',
    payInvoice: 'Consulter et payer',
    viewInvoice: 'Consulter la facture',
    invoiceSubject: 'Facture {{Reference}}',
    invoiceIssuedBody: 'La facture {{Reference}} d’un montant de {{Amount}} est prête. Le paiement est dû le {{Date}}.',
    invoiceChaseBody: 'Il reste {{Amount}} à régler sur la facture {{Reference}}.',
    invoiceOverdueChaseBody: 'Il reste {{Amount}} à régler sur la facture {{Reference}}, échue le {{Date}}.',
    invoiceDueNote: 'Échéance : {{Date}}.',
  },
};

const de: EmailCopy = {
  common: {
    greeting: 'Hallo {{RecipientName}},',
    greetingAnonymous: 'Hallo,',
    footerRights: '&copy; {{Year}} Builderforce. Alle Rechte vorbehalten.',
    supportLine: 'Brauchen Sie Hilfe beim Einstieg? Antworten Sie einfach auf diese E-Mail — ein '
      + 'Mensch liest mit.',
    unsubscribeLine: 'Sie erhalten diese Nachricht, weil Sie ein Builderforce-Konto haben.',
    unsubscribeLabel: 'Abmelden',
  },
  magicLink: {
    subject: 'Ihr Builderforce-Anmeldelink',
    intro: 'Klicken Sie auf die Schaltfläche unten, um sich bei Ihrem Builderforce-Konto anzumelden. '
      + 'Dieser Link läuft in <strong>15 Minuten</strong> ab und kann nur einmal verwendet werden.',
    cta: 'Bei Builderforce anmelden',
    ignoreNote: 'Wenn Sie das nicht angefordert haben, können Sie diese E-Mail bedenkenlos '
      + 'ignorieren — der Link läuft von selbst ab.',
  },
  verificationCode: {
    subject: 'Ihr Builderforce-Bestätigungscode: {{Code}}',
    intro: 'Willkommen bei Builderforce! Geben Sie diesen Code ein, um Ihre E-Mail-Adresse zu '
      + 'bestätigen und Ihr Konto zu aktivieren:',
    expiry: 'Dieser Code läuft in <strong>15 Minuten</strong> ab.',
    ignoreNote: 'Wenn Sie kein Builderforce-Konto erstellt haben, können Sie diese E-Mail '
      + 'bedenkenlos ignorieren — ohne diesen Code wird kein Konto aktiviert.',
  },
  welcome: {
    subject: 'Willkommen bei Builderforce',
    intro: 'Willkommen bei Builderforce — Ihr Konto ist aktiv.',
    roleUnknownBody: 'Builderforce gibt Ihnen eine KI-Belegschaft, die gemeinsam mit Ihrem Team '
      + 'plant, programmiert, prüft und ausliefert — oder vermittelt Sie an Teams, die genau dafür '
      + 'Personal suchen.',
    roleUnknownPrompt: 'Wählen Sie bei der Anmeldung, wie Sie es nutzen möchten, und wir zeigen '
      + 'Ihnen die passenden ersten Schritte.',
    roleUnknownCta: 'Loslegen',
  },
  accountTypeSelected: {
    subjectStandard: 'Ihr Builderforce-Arbeitsbereich ist bereit',
    subjectFreelancer: 'Sie sind bereit, auf Builderforce Aufträge zu finden',
    introStandard: 'Ihr Konto ist zum <strong>Bauen</strong> eingerichtet — Projekte, Boards und '
      + 'eine KI-Belegschaft.',
    introFreelancer: 'Ihr Konto ist als <strong>Engagiert</strong>-Profil eingerichtet — für die '
      + 'Auftragssuche.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce gibt Ihnen eine KI-Belegschaft, die gemeinsam mit Ihrem Team plant, '
        + 'programmiert, prüft und ausliefert. Drei Dinge lohnen sich zuerst:',
      steps: [
        { label: 'Projekt anlegen', detail: 'und das Repository verbinden, an dem gearbeitet werden soll.' },
        { label: 'Agenten einstellen', detail: 'aus der Belegschaft und ihm ein Ticket auf Ihrem Board zuweisen.' },
        { label: 'Team einladen', detail: 'damit alle dasselbe Board, dieselben Agenten und denselben Kontext teilen.' },
      ],
      ctaLabel: 'Dashboard öffnen',
    },
    freelancer: {
      headline: 'Ihr Konto ist auf die Auftragssuche ausgerichtet. Teams durchsuchen diesen '
        + 'Talentpool nach Fähigkeiten und Verfügbarkeit — drei Dinge bringen Sie vor deren Augen:',
      steps: [
        { label: 'Profil vervollständigen', detail: 'Fähigkeiten, Honorar und Verfügbarkeit — genau danach suchen Teams.' },
        { label: 'Profil veröffentlichen', detail: 'ein unveröffentlichtes Profil ist privat und erscheint nicht in der Suche.' },
        { label: 'Offene Aufträge ansehen', detail: 'und sich auf die passenden bewerben.' },
      ],
      ctaLabel: 'Profil vervollständigen',
    },
  },
  adminReset: {
    subject: 'Der Zugang zu Ihrem Builderforce-Konto wurde zurückgesetzt',
    body: 'Ein Administrator hat den Zugang zu Ihrem Builderforce-Konto '
      + '(<strong>{{Email}}</strong>) zurückgesetzt.',
    instructions: 'Klicken Sie auf die Schaltfläche unten, um sich anzumelden. Danach können Sie Ihr '
      + 'Passwort unter <strong>Einstellungen → Konto</strong> ändern. Dieser Link läuft in '
      + '<strong>24 Stunden</strong> ab.',
    cta: 'Bei Builderforce anmelden',
    note: 'Wenn Sie das nicht erwartet haben, wenden Sie sich an Ihren Administrator oder an den Support.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} hat Sie zu {{WorkspaceName}} auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, dem Arbeitsbereich '
      + '<strong>{{WorkspaceName}}</strong> auf Builderforce als <strong>{{Role}}</strong> beizutreten.',
    pitch: 'Builderforce.ai ist Ihre KI-Agenten-Belegschaft — bauen, trainieren und steuern Sie '
      + 'KI-Agenten, die Code ausliefern, Workflows ausführen und Ihre Systeme verbinden.',
    cta: 'Einladung annehmen',
    note: 'Registrieren Sie sich mit dieser E-Mail-Adresse ({{Email}}) und Sie treten '
      + '{{WorkspaceName}} automatisch bei. Wenn Sie das nicht erwartet haben, ignorieren Sie diese E-Mail.',
  },
  chatInvite: {
    subject: '{{InviterName}} hat Sie zu einem Chat auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, im Chat '
      + '<strong>{{ChatTitle}}</strong> in Builderforce mitzuarbeiten.',
    pitch: 'Öffnen Sie Builderforce, um der Unterhaltung beizutreten, Ideen zu teilen und mit dem '
      + 'Team und seinen KI-Agenten zusammenzuarbeiten.',
    cta: 'Chat öffnen',
    note: 'Melden Sie sich mit dieser E-Mail-Adresse ({{Email}}) an, um teilzunehmen. Wenn Sie das '
      + 'nicht erwartet haben, können Sie diese E-Mail ignorieren.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} hat Sie zu einem Canvas auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, am Canvas '
      + '<strong>{{SessionTitle}}</strong> als <strong>{{Role}}</strong> mitzuarbeiten.',
    pitch: 'Öffnen Sie das gemeinsame Canvas, um mit dem Team und seinen KI-Agenten live zu erstellen.',
    cta: 'Canvas öffnen',
    note: 'Verwenden Sie diese E-Mail-Adresse ({{Email}}), um beizutreten. Die Einladung läuft am {{ExpiresAt}} ab. '
      + 'Wenn Sie das nicht erwartet haben, können Sie diese E-Mail ignorieren.',
  },
  llmHealth: {
    intro: 'Die tägliche LLM-Anbieter-Statusprüfung hat Statusänderungen bei {{Count}} Anbietern '
      + 'festgestellt.',
    runAt: 'Ausgeführt um {{Timestamp}}',
    columnVendor: 'Anbieter',
    columnStatus: 'Status',
    columnModels: 'Modelle',
    okOfProbed: '{{Ok}} / {{Probed}} OK',
    failedModels: 'fehlgeschlagene Modelle:',
    reviewLine: 'Die Aufschlüsselung je Modell finden Sie unter',
  },
  byoCredential: {
    subject: 'Handlungsbedarf: Ihre {{Providers}}-Verbindung funktioniert nicht mehr',
    intro: 'Unsere tägliche Prüfung hat <strong>{{Count}}</strong> verbundene Modellanbieter in Ihrem Workspace gefunden, die nicht mehr funktionieren.',
    impact: 'Bis das behoben ist, weichen Aufgaben, die über Ihr eigenes Konto laufen sollten, auf andere Modelle aus – oder laufen gar nicht.',
    checkedAt: 'Geprüft um {{Timestamp}}',
    columnProvider: 'Anbieter',
    columnObserved: 'Was wir festgestellt haben',
    columnAction: 'Was zu tun ist',
    remedyRejected: 'Die Zugangsdaten wurden abgelehnt. Verbinden Sie das Konto neu oder fügen Sie einen neuen API-Schlüssel ein.',
    remedyNotEntitled: 'Das Konto hat sich angemeldet, aber sein Tarif deckt diese Modellkategorie nicht ab. Tarif upgraden oder ein anderes Konto verbinden.',
    remedyCapacity: 'Die Zugangsdaten sind in Ordnung, aber das Konto hat kein Guthaben mehr. Guthaben aufladen oder das Ausgabenlimit erhöhen – ein Neuverbinden ist nicht nötig.',
    remedyUnresolved: 'Die gespeicherten Zugangsdaten waren überhaupt nicht nutzbar (widerrufen, abgelaufen oder in einem anderen Workspace gespeichert). Bitte hier neu verbinden.',
    cta: 'In Einstellungen → Integrationen beheben',
    quietNote: 'Wir senden nur beim ersten Ausfall eines Anbieters eine E-Mail – Sie erhalten diese erst wieder, wenn er sich erholt hat und erneut ausfällt.',
  },
  storageCap: {
    subject80: 'Ihr Builderforce-Arbeitsbereich ist zu {{Percent}} % voll',
    subject100: 'Ihr Builderforce-Arbeitsbereich hat sein Speicherlimit erreicht',
    intro80: 'Ihr Arbeitsbereich hat <strong>{{Percent}} %</strong> seines Datenspeicher-Kontingents verbraucht.',
    intro100: 'Ihr Arbeitsbereich hat sein Datenspeicher-Kontingent erreicht, daher sind neue Chats, Canvas-Änderungen, Uploads und andere Ergänzungen pausiert.',
    usage: '{{Used}} von {{Cap}} belegt.',
    impact100: 'Sie können weiterhin alles lesen, exportieren und löschen. Das Löschen alter Chats oder Canvas gibt sofort Speicher frei, oder Sie wechseln zu einem größeren Tarif.',
    cta: 'Speicher und Tarif verwalten',
    note: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind. Wir senden sie pro Schwellenwert einmal im Monat.',
  },
  creditCap: {
    subject80: 'Ihr Builderforce-Workspace hat {{Percent}} % seiner KI-Credits verbraucht',
    subject100: 'Ihr Builderforce-Workspace hat keine KI-Credits mehr',
    intro80: 'Ihr Workspace hat <strong>{{Percent}} %</strong> der KI-Credits dieses Monats verbraucht.',
    intro100: 'Ihr Workspace hat alle KI-Credits verbraucht, daher sind kostenpflichtige Modelle pausiert. Auto funktioniert weiterhin.',
    usage: '{{Remaining}} von {{Allowance}} monatlichen Credits übrig.',
    impact100: 'Kaufen Sie ein Credit-Paket oder wechseln Sie in einen höheren Tarif, um kostenpflichtige Modelle sofort weiter zu nutzen. Ihr monatliches Kontingent wird zu Beginn des nächsten Abrechnungszeitraums aufgefüllt.',
    cta: 'Credits kaufen oder Tarif upgraden',
    note: 'Sie erhalten diese E-Mail, weil Sie Inhaber dieses Workspaces sind. Wir senden sie einmal im Monat pro Schwelle.',
  },
  planChange: {
    subject: 'Ihr Builderforce-Tarif {{Plan}} ändert sich am {{Date}}',
    intro: 'Wir aktualisieren den Tarif <strong>{{Plan}}</strong> mit einem neuen Kontingentmodell und einem niedrigeren Preis.',
    schedule: 'Ihre aktuellen Limits gelten bis zu Ihrer nächsten Verlängerung am <strong>{{Date}}</strong>. Ab diesem Datum wechselt Ihr Abonnement zum neuen Preis und die neuen Tariflimits gelten.',
    nothingToDo: 'Sie müssen nichts tun. Die Preisänderung erfolgt bei der Verlängerung automatisch, ohne anteilige Berechnung und ohne zusätzliche Kosten.',
    managedAgentHost: 'Ihr Managed-AgentHost-Add-on wechselt bei seiner nächsten Verlängerung ebenfalls zum neuen, niedrigeren Preis, ohne anteilige Berechnung.',
    cta: 'Details zum neuen Tarif ansehen',
    note: 'Sie erhalten diese E-Mail, weil Sie Eigentümer eines kostenpflichtigen Arbeitsbereichs sind. Es ist eine einmalige Mitteilung zu Ihrem Abonnement.',
  },
  apiWallet: {
    statementSubject: 'Ihr Builderforce-API-Kontoauszug für {{Month}}',
    statementIntro: 'Das ist auf Ihrem API-Guthaben im <strong>{{Month}}</strong> passiert.',
    opening: 'Anfangssaldo',
    topUps: 'Aufladungen',
    refunds: 'Erstattungen und Rückbuchungen',
    closing: 'Endsaldo',
    reasonTokens: 'Modellnutzung',
    reasonRequestFee: 'Anfragegebühren',
    reasonByoServiceFee: 'Servicegebühr bei eigenem Schlüssel',
    reasonSavingsShare: 'Anteil an den Router-Einsparungen',
    reasonOther: 'Sonstige Gebühren',
    statementCta: 'Abrechnung öffnen',
    statementNote: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind. Wir senden sie einmal im Monat.',
    declinedSubject: 'Die automatische Aufladung Ihrer Builderforce-API wurde abgelehnt',
    declinedIntro: 'Wir wollten Ihr API-Guthaben automatisch um <strong>{{Amount}}</strong> aufladen, die Karte wurde jedoch abgelehnt. Die automatische Aufladung ist deshalb ausgeschaltet.',
    declinedImpact: 'API-Aufrufe stoppen, sobald das Guthaben null erreicht. Laden Sie das Guthaben auf oder aktualisieren Sie Ihre Karte und schalten Sie die automatische Aufladung wieder ein.',
    declinedCta: 'Abrechnung öffnen',
    declinedNote: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind.',
  },
  report: {
    intro: 'Ihr geplanter <strong>{{ReportType}}</strong>-Bericht ist fertig.',
    noData: 'Keine Daten für diesen Zeitraum.',
    cta: 'In Builderforce öffnen',
    sectionProjects: 'Projekte',
    sectionPortfolios: 'Portfolios',
    sectionAssignees: 'Nach Zuständigem',
    sectionRecentPrs: 'Aktuelle PRs',
    sectionInsights: 'Erkenntnisse',
    sectionStalePrs: 'Liegengebliebene PRs',
    columns: {
      project: 'Projekt',
      portfolio: 'Portfolio',
      status: 'Status',
      deploys: 'Deployments',
      changeFailureRate: 'Fehlerrate %',
      leadTime: 'Durchlaufzeit (Std.)',
      rework: 'Nacharbeit %',
      stuck: 'Steckengeblieben',
      done: 'Erledigt',
      open: 'Offen',
      aiSpend: 'KI-Kosten ($)',
      okrProgress: 'OKR %',
      blocked: 'Blockiert',
      assignee: 'Zuständig',
      kind: 'Art',
      completed: 'Abgeschlossen',
      title: 'Titel',
      repo: 'Repository',
      age: 'Alter (Std.)',
    },
  },
  releaseDigest: {
    subject: 'Neu bei Builderforce diese Woche',
    intro: 'Das ist seit Ihrem letzten Update erschienen — {{Count}} Neuerungen, die Ihr Team heute nutzen kann.',
    cta: 'Neuerungen ansehen',
    outro: 'Sie erhalten Produkt-Updates, weil Sie ein Builderforce-Konto haben. '
      + 'Verwalten Sie Ihre E-Mails unter Einstellungen → E-Mail.',
    categories: {
      new: 'Neu',
      improvement: 'Verbessert',
      fix: 'Behoben',
    },
  },
  shareInvitation: {
    personalLink: 'Dieser Link ist persönlich für Sie. Leiten Sie ihn nicht weiter — wer ihn besitzt, kann in Ihrem Namen antworten.',
    openForm: 'Formular öffnen',
    reviewAndSign: 'Prüfen und unterschreiben',
    reviewAndAcknowledge: 'Prüfen und bestätigen',
    reminderSubject: 'Erinnerung: {{Title}}',
    formInvitationBody: 'Sie wurden gebeten, das Formular „{{Title}}“ auszufüllen.',
    signInvitationBody: 'Sie wurden gebeten, „{{Title}}“ zu unterschreiben.',
    acknowledgeInvitationBody: 'Sie wurden gebeten, „{{Title}}“ zu bestätigen.',
    formReminderBody: 'Sie haben „{{Title}}“ noch nicht ausgefüllt. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    signReminderBody: 'Sie haben „{{Title}}“ noch nicht unterschrieben. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    acknowledgeReminderBody: 'Sie haben „{{Title}}“ noch nicht bestätigt. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    formClosesNote: 'Dieses Formular schließt am {{Date}}.',
    requestExpiresNote: 'Diese Anfrage läuft am {{Date}} ab.',
    payInvoice: 'Ansehen und bezahlen',
    viewInvoice: 'Rechnung ansehen',
    invoiceSubject: 'Rechnung {{Reference}}',
    invoiceIssuedBody: 'Rechnung {{Reference}} über {{Amount}} ist fertig. Die Zahlung ist am {{Date}} fällig.',
    invoiceChaseBody: 'Auf Rechnung {{Reference}} sind noch {{Amount}} offen.',
    invoiceOverdueChaseBody: 'Auf Rechnung {{Reference}} sind noch {{Amount}} offen; sie war am {{Date}} fällig.',
    invoiceDueNote: 'Fällig am {{Date}}.',
  },
};

/**
 * The catalog. Typed as `Record<EmailLocale, EmailCopy>` on purpose: this is the
 * declaration that makes an untranslated string a build failure.
 */
export const EMAIL_MESSAGES: Record<EmailLocale, EmailCopy> = { en, zh, es, fr, de };

/**
 * The ONE accessor every template uses. Falls back to English for a locale that
 * somehow escaped narrowing (defensive — `EmailLocale` should make it impossible),
 * so a bad locale can degrade to English but never render `undefined` into a mail.
 */
export function emailCopy(locale: EmailLocale): EmailCopy {
  return EMAIL_MESSAGES[locale] ?? EMAIL_MESSAGES[DEFAULT_EMAIL_LOCALE];
}

/**
 * THE `{{Placeholder}}` substitution. One implementation, because every template
 * in the codebase interpolates the same marker and three copies of
 * `replaceAll('{{K}}', v)` is three chances to differ on the marker syntax.
 *
 * Substitutes VERBATIM and escapes nothing — catalog copy legitimately contains
 * markup, so escaping here would print the tags. Callers decide: `EmailService`'s
 * `render()` escapes each value first, and `shareInvitationMailer` escapes the
 * whole composed sentence afterwards. Never interpolate an unescaped
 * recipient-supplied value into a string that is then emitted as HTML.
 */
export function fillCopy(template: string, vars: Record<string, string | number> = {}): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{{${key}}}`, String(value)),
    template,
  );
}
