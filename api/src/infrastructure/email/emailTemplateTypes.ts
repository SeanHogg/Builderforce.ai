/**
 * Types of the email template registry: the per-template input shapes, keyed by
 * template id, and what a composer returns. The row/item types the senders have
 * always exported live here and are re-exported from `EmailService`.
 */

import type { EmailCopy } from './emailMessages';

/** The two account shapes a user can hold — mirrors `users.account_type`. */
export type AccountType = 'standard' | 'freelancer';

export interface LlmHealthChangeRow {
  vendor: string;
  previousStatus: string | null;
  currentStatus:  string;
  okCount:        number;
  failedCount:    number;
  probedCount:    number;
  failedModels:   string[]; // model ids that failed in this run
}

/** One newly-broken provider, as classified by `providerAlertFromFailure`. */
export interface ByoCredentialAlertRow {
  provider: string;
  /** `rejected` | `not_entitled` | `capacity` | `unresolved` — selects the remediation
   *  sentence, so the mail says "top up your account" instead of "reconnect" when the
   *  credential is fine and the BUDGET is not. */
  reason: string;
  /** Upstream HTTP status, or 0 when the stored credential never resolved. */
  status: number;
  /** Gateway vendor that was rejected — distinguishes "your ChatGPT subscription"
   *  (`openai-codex`) from "your OpenAI API key" (`openai`) on the same card. */
  vendor: string;
  /** Upstream's own diagnostic, already bounded by the probe. */
  detail: string;
}

/** One announcement in the digest — mirrors the `release_notes` wire shape. */
export interface ReleaseDigestItem {
  version: string;
  title: string;
  body: string | null;
  /** 'new' | 'improvement' | 'fix'; unknown values fall back to 'improvement'. */
  category: string;
}

/** The input each template id takes. Adding a template = one entry here + one composer. */
export interface EmailTemplateInputs {
  magicLink: { name: string; magicUrl: string; anonId?: string | null };
  verificationCode: { name: string; code: string };
  welcome: { name: string; appBaseUrl: string; accountType?: AccountType };
  accountTypeSelected: { name: string; appBaseUrl: string; accountType: AccountType };
  adminPasswordReset: { magicUrl: string };
  workspaceInvite: { workspaceName: string; inviterName: string; signupUrl: string; role: string };
  chatInvite: { chatTitle: string; inviterName: string; chatUrl: string };
  creationSessionInvite: {
    sessionTitle: string;
    inviterName: string;
    sessionUrl: string;
    role: string;
    expiresAt: string;
  };
  llmHealthAlert: { changes: LlmHealthChangeRow[]; timestampIso: string };
  byoCredentialAlert: { rows: ByoCredentialAlertRow[]; timestampIso: string };
  /** The 80% / 100% storage-allowance notice to a workspace's owners. */
  storageCapNotice: { threshold: 80 | 100; usedBytes: number; capBytes: number; appBaseUrl: string };
  /** The 80% / 100% AI-credit notice to a workspace's owners: what is left of the monthly allowance. */
  creditCapNotice: { threshold: 80 | 100; remainingCredits: number; allowanceCredits: number; appBaseUrl: string };
  /** The one-time plan-change notice to a paid workspace's owners; `effectiveDate` is an ISO date (the renewal). */
  planChangeNotice: { plan: 'pro' | 'teams'; effectiveDate: string; appBaseUrl: string; managedAgentHost?: boolean };
  /** The monthly API-wallet statement to a workspace's owners. Amounts are whole US cents. */
  apiBalanceStatement: {
    /** `YYYY-MM` (UTC). */
    month: string;
    openingCents: number;
    topUpsCents: number;
    /** Refunds and chargebacks, as a negative number (or zero). */
    refundsCents: number;
    /** Debits by charge reason (`tokens`, `request_fee`, …), each a positive number of cents. */
    debits: Array<{ reason: string; amountCents: number }>;
    closingCents: number;
    appBaseUrl: string;
  };
  /** An auto-reload charge was declined and the rule switched itself off. */
  apiAutoReloadDeclined: { reloadCents: number; appBaseUrl: string };
  report: { subject: string; report: Record<string, unknown> };
  releaseDigest: {
    name: string | null;
    items: ReleaseDigestItem[];
    appBaseUrl: string;
    unsubscribeUrl: string;
  };
}

export type EmailTemplateId = keyof EmailTemplateInputs;

/** A composed message, ready for `deliver`: everything but the recipient, locale and transport. */
export interface ComposedEmail {
  subject: string;
  body: string;
  vars?: Record<string, string>;
  unsubscribeUrl?: string;
  /** Account-critical messages cannot silently no-op when no provider is configured. */
  requireProvider?: boolean;
}

/** A pure function of (catalog copy, input, recipient) — no I/O, so every entry is unit-testable. */
export type EmailComposer<K extends EmailTemplateId> = (
  copy: EmailCopy,
  input: EmailTemplateInputs[K],
  to: string,
) => ComposedEmail;

export type EmailTemplateRegistry = { [K in EmailTemplateId]: EmailComposer<K> };
