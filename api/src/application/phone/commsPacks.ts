/**
 * COMMUNICATIONS CREDIT PACKS — the comms entry of the shared pack flow
 * (`billing/prepaidPacks.ts`); this file is only DATA.
 *
 * ── WHY PACKS AND NOT AN AMOUNT FIELD ────────────────────────────────────────
 * A free-text amount is a price the buyer sets. Fixed packs mean the value being
 * charged is one of a handful this platform published, which makes `assertCovers` a
 * real check rather than a comparison against whatever the client asked for. (The
 * first cut of `POST /api/phone/topup` took `{ cents, reference }` — an endpoint that
 * CREATES MONEY on request; the flow is a verified checkout now.)
 *
 * Credit is US cents of communications spend, granted one to one with the money
 * charged, deliberately: a "bonus credit" tier would make the balance mean something
 * other than the money behind it, and the ledger's whole job is that they agree.
 */
import { formatUsdCents, type PrepaidPackProduct } from '../billing/prepaidPackProduct';
import { comms } from './commsBalance';

/** The `purchaseKind` stamped on the session — this flow's name for itself, and
 *  what stops another flow's paid session being redeemed as phone credit. */
export const COMMS_TOPUP_KIND = 'comms_topup';

export const COMMS_PACKS = [
  { id: 'comms-10', amountCents: 1000, units: 1000 },
  { id: 'comms-25', amountCents: 2500, units: 2500 },
  { id: 'comms-50', amountCents: 5000, units: 5000 },
] as const;

export const commsPackProduct: PrepaidPackProduct = {
  kind: COMMS_TOPUP_KIND,
  wallet: comms,
  packs: () => COMMS_PACKS,
  expiryMonths: null,
  grantKind: 'topup',
  paymentsUnavailableStatus: 400,
  wording: {
    wrongKind: 'That payment was not for communications credit',
    notYours: 'That payment belongs to a different workspace',
    packMissing: 'That communications credit pack does not exist',
    packGone: 'That communications credit pack no longer exists',
    notCovered: 'That payment did not cover the credit pack',
  },
  productName: (pack) => `Communications credit — ${formatUsdCents(pack.amountCents)}`,
  memo: (pack) => `Communications credit — ${formatUsdCents(pack.amountCents)}`,
  // The CONSOLE, not the shop. `/crm/phone` renders the public marketing shell
  // (it is in `PUBLIC_SHELL_PREFIXES`), so returning a paying operator there would drop
  // them out of the app chrome onto a page trying to sell them the thing they just
  // bought more of.
  returnUrls: (_env, ctx) => ({
    successUrl: `${ctx.appUrl}/inbox?tab=phone&topup={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${ctx.appUrl}/inbox?tab=phone&topup=cancelled`,
  }),
  // Same tenant + same pack + same day = one session, so a double-click does not open
  // two checkouts the buyer could pay twice.
  checkoutKey: (tenantId, packId) => `comms:${tenantId}:${packId}`,
  keyDaily: true,
  creditReference: ({ paymentRef }) => `phone:topup:${paymentRef}`,
};
