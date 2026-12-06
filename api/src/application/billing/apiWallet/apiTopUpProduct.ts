/**
 * API TOP-UPS — the `api_usd` entry of the shared pack flow (`billing/prepaidPacks.ts`); DATA plus
 * the amount rule.
 *
 * Unlike a credit pack, the OWNER chooses the amount (cents, at least the minimum): a pack id is
 * `api-usd-<cents>` and {@link resolveApiTopUpPack} is the only place that turns one into a pack, so
 * the floor and the ceiling are checked at start AND again when the paid session is read back
 * (`assertCovers`). One cent of payment is one cent of balance, no bonus. The credit expires after
 * twelve months and is keyed on the payment, so the redirect and the webhook (and a webhook delivered
 * twice) land on ONE ledger row. Stripe Tax applies at checkout like every pack.
 *
 * The checkout asks the processor to keep the card (`savesCardForOffSession`); the `credited` hook
 * records which card that was, which is what auto-reload later charges. A refund or lost dispute
 * claws the top-up back (`reversesOnRefund`).
 */
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { fetchSavedCard } from '../../../infrastructure/payment/stripeOffSession';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { formatUsdCents, type PackSettlement, type PrepaidPack, type PrepaidPackProduct } from '../prepaidPackProduct';
import { saveFundingCard } from './apiWalletFundingRepository';
import { apiUsdWallet } from '../../apiWallet/apiLedger';
import { API_MIN_TOP_UP_CENTS } from '../../pricing/apiPriceCard';
import {
  API_TOP_UP_EXPIRY_MONTHS,
  API_TOP_UP_KIND,
  MAXIMUM_API_TOP_UP_CENTS,
  invalidateApiBalanceView,
} from './apiFunding';

const SOURCE = 'application/billing/apiWallet/apiTopUpProduct.ts';
const PACK_ID_PREFIX = 'api-usd-';

/** Suggested amounts the UI offers; any whole-cent amount in range is accepted. */
const SUGGESTED_TOP_UP_CENTS = [1_000, 2_500, 5_000, 10_000] as const;

export const apiTopUpPackId = (amountCents: number): string => `${PACK_ID_PREFIX}${amountCents}`;

const packOf = (amountCents: number): PrepaidPack => ({ id: apiTopUpPackId(amountCents), amountCents, units: amountCents });

/** The pack for a pack id, or null when it is not `api-usd-<whole cents>` inside the allowed range. */
export function resolveApiTopUpPack(packId: string): PrepaidPack | null {
  if (!packId.startsWith(PACK_ID_PREFIX)) return null;
  const digits = packId.slice(PACK_ID_PREFIX.length);
  if (!/^\d+$/.test(digits)) return null;
  const cents = Number(digits);
  return Number.isSafeInteger(cents) && cents >= API_MIN_TOP_UP_CENTS && cents <= MAXIMUM_API_TOP_UP_CENTS ? packOf(cents) : null;
}

/** Remember the card the top-up's checkout saved. A failure is reported, never allowed to undo the credit. */
async function rememberSavedCard(db: Db, env: Env, settlement: PackSettlement): Promise<void> {
  const intentId = settlement.verified.session.paymentIntentId;
  if (!env.STRIPE_SECRET_KEY || !intentId) return;
  try {
    const card = await fetchSavedCard(env.STRIPE_SECRET_KEY, intentId);
    if (card) await saveFundingCard(db, settlement.tenantId, card);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'rememberSavedCard', context: { tenantId: settlement.tenantId } });
  }
}

export const apiTopUpProduct: PrepaidPackProduct = {
  kind: API_TOP_UP_KIND,
  wallet: apiUsdWallet,
  packs: () => SUGGESTED_TOP_UP_CENTS.map(packOf),
  resolvePack: resolveApiTopUpPack,
  expiryMonths: API_TOP_UP_EXPIRY_MONTHS,
  grantKind: 'topup',
  paymentsUnavailableStatus: 503,
  savesCardForOffSession: true,
  reversesOnRefund: true,
  wording: {
    wrongKind: 'That payment was not an API top-up',
    notYours: 'That payment belongs to a different workspace',
    packMissing: 'That API top-up amount is not allowed',
    packGone: 'That API top-up amount is not allowed',
    notCovered: 'That payment did not cover the API top-up',
  },
  productName: (pack) => `Builderforce API balance — ${formatUsdCents(pack.amountCents)}`,
  memo: (pack) => `API balance top-up (${formatUsdCents(pack.amountCents)})`,
  returnUrls: (_env, ctx) => ({
    successUrl: `${ctx.appUrl}/billing?apiBalance={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${ctx.appUrl}/billing?apiBalance=cancelled`,
  }),
  // Same workspace + same amount + same day = one session, so a double-click does not open two checkouts.
  checkoutKey: (tenantId, packId) => `api-usd:${tenantId}:${packId}`,
  keyDaily: true,
  creditReference: ({ paymentRef }) => `api-usd:topup:${paymentRef}`,
  hooks: {
    async credited(db, env, settlement) {
      await rememberSavedCard(db, env, settlement);
      await invalidateApiBalanceView(env, settlement.tenantId);
    },
  },
};
