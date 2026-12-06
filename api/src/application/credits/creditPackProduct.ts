/**
 * AI-CREDIT PACKS — the credits entry of the shared pack flow (`billing/prepaidPacks.ts`);
 * this file is only DATA.
 *
 * A pack grants credits one to one with its size and no bonus, so the balance means what the
 * money behind it means. A bought pack lasts `CREDIT_PACK_EXPIRY_MONTHS` (the monthly plan
 * allowance, by contrast, expires at period end). The wallet is the shared `aiCreditsWallet`:
 * one wallet for every paid call, Spawn builds included.
 */
import { formatUsdCents, type PrepaidPackProduct } from '../billing/prepaidPackProduct';
import { aiCreditsWallet, CREDIT_PACK_EXPIRY_MONTHS } from './creditLedger';

/** The `purchaseKind` stamped on the session: what stops another flow's paid session being redeemed as credits. */
export const AI_CREDITS_KIND = 'ai_credits';

export const CREDIT_PACKS = [
  { id: 'credits-10', amountCents: 1000, units: 1000 },
  { id: 'credits-20', amountCents: 2000, units: 2000 },
  { id: 'credits-50', amountCents: 5000, units: 5000 },
  { id: 'credits-100', amountCents: 10000, units: 10000 },
] as const;

const creditsLabel = (units: number): string => units.toLocaleString('en-US');

export const creditPackProduct: PrepaidPackProduct = {
  kind: AI_CREDITS_KIND,
  wallet: aiCreditsWallet,
  packs: () => CREDIT_PACKS,
  expiryMonths: CREDIT_PACK_EXPIRY_MONTHS,
  grantKind: 'pack',
  reversesOnRefund: true,
  paymentsUnavailableStatus: 503,
  wording: {
    wrongKind: 'That payment was not for AI credits',
    notYours: 'That payment belongs to a different workspace',
    packMissing: 'That AI credit pack does not exist',
    packGone: 'That AI credit pack no longer exists',
    notCovered: 'That payment did not cover the AI credit pack',
  },
  productName: (pack) => `AI credits — ${creditsLabel(pack.units)}`,
  memo: (pack) => `AI credits — ${creditsLabel(pack.units)} pack (${formatUsdCents(pack.amountCents)})`,
  // The billing page of the app, where the balance lives.
  returnUrls: (_env, ctx) => ({
    successUrl: `${ctx.appUrl}/billing?credits={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${ctx.appUrl}/billing?credits=cancelled`,
  }),
  // Same workspace + same pack + same day = one session, so a double-click does not open two checkouts.
  checkoutKey: (tenantId, packId) => `ai-credits:${tenantId}:${packId}`,
  keyDaily: true,
  creditReference: ({ paymentRef }) => `ai-credits:pack:${paymentRef}`,
};
