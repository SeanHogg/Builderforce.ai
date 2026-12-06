/**
 * API AUTO-RELOAD — the one place the platform charges a card by itself (zero-cost-platform §8.5).
 *
 * {@link maybeAutoReload} is called by the API charge path right after a settle (through
 * `afterApiSettle`): when the owner's opt-in rule says the balance is now below the threshold and
 * the month's ceiling allows it, it charges the saved card OFF-SESSION for the owner's reload amount
 * and credits the wallet. The rule decisions are `autoReloadPolicy.ts` (pure); this module gathers
 * the state and acts.
 *
 * Safe to call on every settle and from concurrent workers:
 *  - the charge carries an idempotency key naming the tenant, the month and the reload's ordinal in
 *    that month, so two workers deciding at once get the SAME PaymentIntent;
 *  - the credit is keyed on that PaymentIntent, so a PaymentIntent that succeeded but whose credit
 *    write failed is credited by the next call (same key => same PaymentIntent) exactly once;
 *  - a DECLINE switches the rule off (so a dead card is never retried on every call) and emails the
 *    owners; any other failure is reported and retried on the next settle, switching nothing off.
 *
 * The call is awaited by neither the caller's response nor its settle: a failure here never fails a
 * paid API call, so everything is caught and reported.
 */
import type { Env } from '../../../env';
import { resolveAppBaseUrl } from '../../../env';
import { buildDatabase, type Db } from '../../../infrastructure/database/connection';
import { sendApiAutoReloadDeclinedEmail } from '../../../infrastructure/email/EmailService';
import { chargeSavedCard } from '../../../infrastructure/payment/stripeOffSession';
import { calculateTax, recordTaxTransaction, stripeTaxEnabled } from '../../../infrastructure/payment/stripeTax';
import { sendTransactionalEmail } from '../../email/sendEmail';
import { addUtcMonths } from '../../kernel/ledgerExpiry';
import { utcMonthStart } from '../../llm/tokenUsage';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { listTenantRecipients } from '../../tenant/tenantRecipients';
import { apiUsdWallet } from '../../apiWallet/apiLedger';
import {
  API_RELOAD_REFERENCE_PREFIX,
  API_TOP_UP_EXPIRY_MONTHS,
  API_TOP_UP_KIND,
  invalidateApiBalanceView,
} from './apiFunding';
import { apiTopUpPackId } from './apiTopUpProduct';
import { autoReloadedSince, disableAutoReload, loadFundingSettings } from './apiWalletFundingRepository';
import { decideReload, type ReloadSkipReason } from './autoReloadPolicy';

const SOURCE = 'application/billing/apiWallet/autoReload.ts';
const OWNER_ROLES = ['owner'] as const;

export type AutoReloadOutcome =
  | { status: 'skipped'; reason: ReloadSkipReason }
  | { status: 'reloaded'; amountCents: number; credited: boolean }
  | { status: 'declined' }
  | { status: 'failed' };

const monthKey = (now: Date): string => now.toISOString().slice(0, 7);

/** Tell the owners the card was declined. One undeliverable address never suppresses the others. */
async function notifyDeclined(env: Env, db: Db, tenantId: number, reloadCents: number): Promise<void> {
  const recipients = await listTenantRecipients(db, tenantId, OWNER_ROLES);
  const appBaseUrl = resolveAppBaseUrl(env);
  await Promise.all(recipients.map(async ({ email }) => {
    try {
      await sendTransactionalEmail(env, db, email, ({ locale }) =>
        sendApiAutoReloadDeclinedEmail(env, email, { reloadCents, appBaseUrl }, locale));
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'notifyDeclined', context: { tenantId } });
    }
  }));
}

/**
 * Reload the tenant's API wallet when its rule says so. Never throws: a failure is reported and
 * answered `failed`. `db` and `now` are seams for callers that already hold a handle (and tests).
 */
export async function maybeAutoReload(
  env: Env,
  tenantId: number,
  opts: { db?: Db; now?: Date } = {},
): Promise<AutoReloadOutcome> {
  const now = opts.now ?? new Date();
  try {
    const db = opts.db ?? buildDatabase(env);
    const settings = await loadFundingSettings(db, tenantId);
    // The cheap exit first: most calls belong to tenants with no rule, and cost one indexed read.
    if (!settings.enabled) return { status: 'skipped', reason: 'off' };

    const [balanceCents, reloaded] = await Promise.all([
      apiUsdWallet.balance(db, env, tenantId),
      autoReloadedSince(db, tenantId, utcMonthStart(now)),
    ]);
    const verdict = decideReload({
      rule: settings,
      hasSavedCard: settings.hasSavedCard,
      balanceCents,
      reloadedThisMonthCents: reloaded.cents,
    });
    if (!verdict.reload) return { status: 'skipped', reason: verdict.reason };
    if (!env.STRIPE_SECRET_KEY || !settings.stripeCustomerId || !settings.stripePaymentMethodId) {
      return { status: 'skipped', reason: 'no_card' };
    }

    const chargeKey = `api-reload:${tenantId}:${monthKey(now)}:${reloaded.count + 1}`;
    // Stripe Tax (when on): the card is charged the tax-inclusive total; the wallet is still
    // credited the pre-tax amount below. The calculation shares the charge's key, so a retried
    // reload prices the SAME total.
    const tax = stripeTaxEnabled(env)
      ? await calculateTax(env.STRIPE_SECRET_KEY, {
        customerId: settings.stripeCustomerId,
        amountCents: verdict.amountCents,
        currency: 'usd',
        reference: chargeKey,
        idempotencyKey: `${chargeKey}:tax`,
      })
      : null;

    const charge = await chargeSavedCard(env.STRIPE_SECRET_KEY, {
      card: { customerId: settings.stripeCustomerId, paymentMethodId: settings.stripePaymentMethodId },
      amountCents: tax?.amountTotalCents ?? verdict.amountCents,
      currency: 'usd',
      description: 'Builderforce API balance auto-reload',
      metadata: {
        purchaseKind: API_TOP_UP_KIND,
        tenantId: String(tenantId),
        packId: apiTopUpPackId(verdict.amountCents),
        amountCents: String(verdict.amountCents),
        autoReload: 'true',
        ...(tax ? { tax_calculation: tax.calculationId } : {}),
      },
      idempotencyKey: chargeKey,
    });

    if (charge.status === 'declined') {
      await disableAutoReload(db, tenantId, 'card_declined');
      await notifyDeclined(env, db, tenantId, verdict.amountCents);
      return { status: 'declined' };
    }

    if (tax) {
      // The money moved; a failed commit must not strand the credit. It is reported and the
      // keyed call is repeatable by an operator (same calculation, same PaymentIntent reference).
      try {
        await recordTaxTransaction(env.STRIPE_SECRET_KEY, {
          calculationId: tax.calculationId,
          reference: `${API_RELOAD_REFERENCE_PREFIX}${charge.paymentIntentId}`,
          idempotencyKey: `${chargeKey}:tax-transaction`,
        });
      } catch (error) {
        reportCaughtError(error, { source: SOURCE, operation: 'recordTaxTransaction', context: { tenantId, paymentIntentId: charge.paymentIntentId } });
      }
    }

    const credited = await apiUsdWallet.credit(db, env, {
      tenantId,
      amount: verdict.amountCents,
      reference: `${API_RELOAD_REFERENCE_PREFIX}${charge.paymentIntentId}`,
      memo: 'API balance auto-reload',
      metadata: { kind: 'topup', autoReload: true, paymentRef: charge.paymentIntentId },
      expiresAt: addUtcMonths(now, API_TOP_UP_EXPIRY_MONTHS),
    });
    await invalidateApiBalanceView(env, tenantId);
    return { status: 'reloaded', amountCents: verdict.amountCents, credited };
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'maybeAutoReload', context: { tenantId } });
    return { status: 'failed' };
  }
}
