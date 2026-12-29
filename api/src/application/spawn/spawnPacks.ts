/**
 * SPAWN'S CREDIT PACKS — the Spawn entry of the shared pack flow
 * (`billing/prepaidPacks.ts`); this file is only DATA.
 *
 * What each pack costs and grants is `spawnCatalog.ts`. Spawn spends from the shared AI-credit
 * wallet (`credits/creditLedger.ts`), so a pack bought here is the same credits as one bought
 * on the billing page, and expires like it.
 *
 * Packs are only sold inside a PAID membership, so selling them outside one would take money
 * for something a trial could stop the buyer using next week: the `starting` hook refuses first.
 */
import { formatUsdCents, type PrepaidPackProduct } from '../billing/prepaidPackProduct';
import { SPAWN_CREDIT_PACKS } from './spawnCatalog';
import { assertSpawnPaidMember } from './spawnMembership';
import { spawnReturnUrl, type SpawnReturn } from './spawnReturn';
import { aiCreditsWallet, CREDIT_PACK_EXPIRY_MONTHS } from '../credits/creditLedger';

/** The `purchaseKind` stamped on a Spawn pack session. Its value is byte-stable: sessions opened before the move to credits carry it. */
export const SPAWN_TOKENS_KIND = 'spawn_tokens';

export const spawnPackProduct: PrepaidPackProduct = {
  kind: SPAWN_TOKENS_KIND,
  wallet: aiCreditsWallet,
  packs: () => SPAWN_CREDIT_PACKS.map((pack) => ({ id: pack.id, amountCents: pack.cents, units: pack.credits })),
  expiryMonths: CREDIT_PACK_EXPIRY_MONTHS,
  grantKind: 'pack',
  paymentsUnavailableStatus: 400,
  wording: {
    wrongKind: 'That payment was not for the Roblox builder',
    notYours: 'That payment belongs to a different account',
    packMissing: 'That credit pack does not exist',
    packGone: 'That credit pack no longer exists',
    notCovered: 'That payment did not cover the credit pack',
  },
  productName: (pack) => `Roblox builder AI credits — ${pack.units.toLocaleString('en-US')}`,
  memo: (pack) => `Roblox builder AI credits — ${formatUsdCents(pack.amountCents)} pack`,
  returnUrls: (_env, ctx) => {
    const back = spawnReturnUrl(ctx.appUrl, ctx.returnTo as SpawnReturn | undefined);
    return { successUrl: `${back}tokens={CHECKOUT_SESSION_ID}`, cancelUrl: `${back}tokens=cancelled` };
  },
  // Same account + same pack + same day = one session, so a double-click does not open
  // two checkouts the buyer could pay twice.
  checkoutKey: (tenantId, packId) => `spawn-tokens:${tenantId}:${packId}`,
  keyDaily: true,
  creditReference: ({ paymentRef }) => `spawn:tokens:${paymentRef}`,
  hooks: {
    async starting(db, env, ctx) {
      await assertSpawnPaidMember(db, env, { tenantId: ctx.tenantId, userId: ctx.userId ?? '' });
    },
  },
};
