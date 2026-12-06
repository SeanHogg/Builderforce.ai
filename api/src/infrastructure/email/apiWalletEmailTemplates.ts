/**
 * Registry entries for the API wallet's two mails to a workspace's owners (zero-cost-platform §8.5):
 * the monthly statement and the auto-reload decline notice. Pure composers keyed by template id; see
 * `emailTemplateRegistry`. Every figure is a server-controlled number, so it is interpolated with
 * `fill` (no escaping pass needed).
 */
import { centsToDecimalString } from '../../domain/shared/money';
import { cta, fill, greeting, MUTED, p } from './emailChrome';
import type { EmailCopy } from './emailMessages';
import type { EmailComposer, EmailTemplateRegistry } from './emailTemplateTypes';

/** `$12.34`, or `-$12.34` for a negative amount. */
export function formatUsdAmount(cents: number): string {
  const body = `$${centsToDecimalString(Math.abs(cents))}`;
  return cents < 0 ? `-${body}` : body;
}

const REASON_LABELS = (copy: EmailCopy['apiWallet']): Record<string, string> => ({
  tokens: copy.reasonTokens,
  request_fee: copy.reasonRequestFee,
  byo_service_fee: copy.reasonByoServiceFee,
  savings_share: copy.reasonSavingsShare,
});

const CELL = 'padding:6px 0; border-bottom:1px solid #e2e8f0;';

const row = (label: string, amount: string, bold = false): string =>
  `<tr><td style="${CELL}${bold ? ' font-weight:600;' : ''}">${label}</td><td style="${CELL} text-align:right;${bold ? ' font-weight:600;' : ''}">${amount}</td></tr>`;

const apiBalanceStatement: EmailComposer<'apiBalanceStatement'> = (copy, input) => {
  const words = copy.apiWallet;
  const labels = REASON_LABELS(words);
  const lines = [
    row(words.opening, formatUsdAmount(input.openingCents)),
    row(words.topUps, formatUsdAmount(input.topUpsCents)),
    ...(input.refundsCents !== 0 ? [row(words.refunds, formatUsdAmount(input.refundsCents))] : []),
    ...input.debits.map((debit) => row(labels[debit.reason] ?? words.reasonOther, formatUsdAmount(-debit.amountCents))),
    row(words.closing, formatUsdAmount(input.closingCents), true),
  ].join('');
  return {
    subject: fill(words.statementSubject, { Month: input.month }),
    body: greeting(copy, false)
      + p(fill(words.statementIntro, { Month: input.month }))
      + `\n      <table style="width:100%; border-collapse:collapse; margin:0 0 16px;">${lines}</table>`
      + cta(`${input.appBaseUrl}/billing`, words.statementCta)
      + p(words.statementNote, MUTED),
  };
};

const apiAutoReloadDeclined: EmailComposer<'apiAutoReloadDeclined'> = (copy, input) => {
  const words = copy.apiWallet;
  const vars = { Amount: formatUsdAmount(input.reloadCents) };
  return {
    subject: words.declinedSubject,
    body: greeting(copy, false)
      + p(fill(words.declinedIntro, vars))
      + p(words.declinedImpact)
      + cta(`${input.appBaseUrl}/billing`, words.declinedCta)
      + p(words.declinedNote, MUTED),
  };
};

export const API_WALLET_EMAIL_TEMPLATES: Pick<EmailTemplateRegistry, 'apiBalanceStatement' | 'apiAutoReloadDeclined'> = {
  apiBalanceStatement,
  apiAutoReloadDeclined,
};
