/**
 * The shape of the server-side email catalog. `EmailCopy` is an exhaustive interface
 * rather than a loose record, so `Record<EmailLocale, EmailCopy>` (in `emailMessages.ts`)
 * makes the compiler the completeness check: adding a string here fails the build until
 * every locale module has it.
 */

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
