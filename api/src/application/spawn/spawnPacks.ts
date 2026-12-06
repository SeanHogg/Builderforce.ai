/**
 * SPAWN'S TOKEN PACKS — the Spawn entry of the shared pack flow
 * (`billing/prepaidPacks.ts`); this file is only DATA.
 *
 * What each pack costs and grants is `spawnCatalog.ts`. Moving Spawn's wallet to
 * another denomination (zero-cost-platform Phase 2) is a change to `wallet` and to the
 * `units` mapping here — the flow does not change.
 *
 * Tokens only spend inside a membership, so selling them outside a PAID one would take
 * money for something a trial could stop the buyer using next week: the `starting` hook
 * refuses first.
 */
import { formatUsdCents, type PrepaidPackProduct } from '../billing/prepaidPackProduct';
import { SPAWN_TOKEN_PACKS } from './spawnCatalog';
import { assertSpawnPaidMember } from './spawnMembership';
import { spawnReturnUrl, type SpawnReturn } from './spawnReturn';
import { spawnWallet } from './spawnWallet';

/** The `purchaseKind` stamped on a token-pack session. */
export const SPAWN_TOKENS_KIND = 'spawn_tokens';

export const spawnPackProduct: PrepaidPackProduct = {
  kind: SPAWN_TOKENS_KIND,
  wallet: spawnWallet,
  packs: () => SPAWN_TOKEN_PACKS.map((pack) => ({ id: pack.id, amountCents: pack.cents, units: pack.tokens })),
  expiryMonths: null,
  grantKind: 'topup',
  paymentsUnavailableStatus: 400,
  wording: {
    wrongKind: 'That payment was not for Spawn',
    notYours: 'That payment belongs to a different account',
    packMissing: 'That token pack does not exist',
    packGone: 'That token pack no longer exists',
    notCovered: 'That payment did not cover the token pack',
  },
  productName: (pack) => `Spawn tokens — ${pack.units.toLocaleString('en-US')}`,
  memo: (pack) => `Spawn tokens — ${formatUsdCents(pack.amountCents)} pack`,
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
