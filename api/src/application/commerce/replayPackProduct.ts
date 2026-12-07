/**
 * SESSION-REPLAY RECORDING PACKS — the replay entry of the shared pack flow
 * (`billing/prepaidPacks.ts`); what is replay-specific, as DATA and two hooks.
 *
 * - The packs are the published `session-replay` listing (`loadReplayCatalog`), the D4
 *   ladder when it is missing.
 * - A pack expires twelve months after it is credited (`REPLAY_CREDIT_TTL_MONTHS`),
 *   enforced by the wallet primitive's expiry.
 * - The return URL is the caller's, but only on the app's own origin: the processor
 *   redirects the buyer there after payment, so an arbitrary origin would make the
 *   checkout an open redirect.
 * - The money agreement is an `orders` row written before the credit (`insertPaidOrder`);
 *   no `usd_cents` entry is written on the tenant account (that denomination is
 *   payout-shaped and would look like cash to send).
 * - Traces: checkout started / session created / payment completed / credits added.
 */
import { resolveAppUrlEntries, type Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { PrepaidPackError, type PrepaidPackProduct } from '../billing/prepaidPackProduct';
import { recordReplayTrace, REPLAY_TRACE_VERBS } from '../replay/replayTrace';
import {
  loadReplayCatalog,
  REPLAY_CREDIT_TTL_MONTHS,
  replayCheckoutIdempotencyKey,
} from './replayCatalog';
import { insertPaidOrder, replayPackCreditReference } from './replayPackSettlement';
import { REPLAY_PACK_KIND } from './replayPacks';
import { replayWallet } from './replayWallet';

/** The app's own origins: every entry of `APP_URL` (a comma-separated allow-list). */
function appOrigins(env: Pick<Env, 'APP_URL'>): Set<string> {
  const origins = new Set<string>();
  for (const entry of resolveAppUrlEntries(env)) {
    try {
      origins.add(new URL(entry).origin);
    } catch (error) {
      // A malformed allow-list entry names no origin; it is reported so the misconfiguration is seen.
      reportCaughtError(error, { source: 'application/commerce/replayPackProduct.ts', operation: 'appOrigins', context: { entry } });
    }
  }
  return origins;
}

const invalidReturn = (message: string) => new PrepaidPackError(message, 400, 'invalid_return_url');

export const replayPackProduct: PrepaidPackProduct = {
  kind: REPLAY_PACK_KIND,
  wallet: replayWallet,
  packs: async (env, db) => (await loadReplayCatalog(env, db)).packs,
  expiryMonths: REPLAY_CREDIT_TTL_MONTHS,
  grantKind: 'pack',
  paymentsUnavailableStatus: 503,
  wording: {
    wrongKind: 'That payment was not for a session-replay pack',
    notYours: 'That payment belongs to a different workspace',
    packMissing: 'That recording pack does not exist',
    packGone: 'That recording pack no longer exists',
    notCovered: 'That payment did not cover the recording pack',
  },
  productName: (pack) => `Session replay recordings — ${pack.units.toLocaleString('en-US')}`,
  memo: (pack) => `Session replay recordings — ${pack.units.toLocaleString('en-US')} (${pack.id})`,
  returnUrls: (env, ctx) => {
    let base: URL;
    try {
      base = new URL(String(ctx.returnTo ?? ''));
    } catch {
      throw invalidReturn('returnUrl must be an absolute URL');
    }
    if (!appOrigins(env).has(base.origin)) throw invalidReturn('returnUrl must be on the app origin');
    return {
      // Only origin + path: a return url cannot smuggle a query string back through the
      // processor. The session id is what settlement needs.
      successUrl: `${base.origin}${base.pathname}?replay_pack={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${base.origin}${base.pathname}?replay_pack=cancelled`,
    };
  },
  // Hour-bucketed by the catalog, so the key is complete: no daily suffix.
  checkoutKey: replayCheckoutIdempotencyKey,
  keyDaily: false,
  creditReference: ({ checkoutSessionId }) => replayPackCreditReference(checkoutSessionId),
  // `userId` is the member who pressed Buy; null for the auto-recharge offer.
  metadata: (ctx) => ({ buyerRef: ctx.userId ?? 'autorecharge' }),
  hooks: {
    async starting(db, env, ctx, pack) {
      await recordReplayTrace(env, db, {
        tenantId: ctx.tenantId,
        verb: REPLAY_TRACE_VERBS.checkoutStarted,
        actorId: ctx.userId,
        summary: `Started checkout for ${pack.id}`,
        metadata: { packId: pack.id, units: pack.units, amountCents: pack.amountCents, buyerRef: ctx.userId ?? 'autorecharge' },
      });
    },
    async started(db, env, ctx, pack, session) {
      await recordReplayTrace(env, db, {
        tenantId: ctx.tenantId,
        verb: REPLAY_TRACE_VERBS.checkoutSessionCreated,
        actorId: ctx.userId,
        summary: `Opened checkout ${session.sessionId}`,
        metadata: { packId: pack.id, sessionId: session.sessionId, amountCents: pack.amountCents },
      });
    },
    async beforeCredit(db, env, { tenantId, checkoutSessionId, pack, verified }) {
      const order = await insertPaidOrder(db, env, {
        tenantId,
        buyerRef: verified.metadata.buyerRef ?? null,
        pack,
        checkoutSessionId,
        catalogItemId: (await loadReplayCatalog(env, db)).listingId,
      });
      return { orderId: order.id };
    },
    async credited(db, env, { tenantId, checkoutSessionId, pack, verified }, state) {
      await recordReplayTrace(env, db, {
        tenantId,
        verb: REPLAY_TRACE_VERBS.paymentCompleted,
        summary: `Paid ${pack.id} (${pack.units} recordings)`,
        metadata: {
          packId: pack.id,
          checkoutSessionId,
          paymentRef: verified.paymentRef,
          orderId: state.orderId,
          amountCents: pack.amountCents,
          units: pack.units,
        },
      });
      await recordReplayTrace(env, db, {
        tenantId,
        verb: REPLAY_TRACE_VERBS.creditsAdded,
        summary: `Credited ${pack.units} recordings`,
        metadata: { packId: pack.id, checkoutSessionId, units: pack.units },
      });
    },
  },
};
