/**
 * BUYING A PREPAID PACK — the one start / complete flow behind every wallet top-up.
 *
 * Three moves, the platform's standard one-off purchase:
 *
 *   1. {@link startPrepaidPack} opens a hosted checkout (`startCheckout`) for a fixed
 *      pack and stamps the product, tenant and pack into the session metadata.
 *   2. The processor takes the money.
 *   3. {@link completePrepaidPack} reads the session BACK from the processor
 *      (`verifyPaidCheckout`: configured, exists, paid, right kind, this tenant's),
 *      checks the capture covers the pack, and only then credits the wallet.
 *
 * The credit is keyed on the payment (a product's `creditReference`), so the redirect
 * and the webhook (`ONE_OFF_SETTLERS`, `prepaidPackSettler`) — and a webhook delivered
 * twice — land on ONE ledger row: whoever arrives second gets `applied: false` and
 * credits nothing.
 *
 * Packs, not an amount field: a free-text amount is a price the buyer sets, and fixed
 * packs make `assertCovers` a real check. A product is DATA (`prepaidPackProduct.ts`);
 * nothing here knows comms, Spawn or replay.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { signedTenantId } from '../../infrastructure/payment/signedTenantId';
import { addUtcMonths } from '../kernel/ledgerExpiry';
import { startCheckout } from '../finance/startCheckout';
import { assertCovers, verifyPaidCheckout } from '../finance/verifiedCheckout';
import {
  PrepaidPackError,
  type PackSettlement,
  type PackStartContext,
  type PrepaidPack,
  type PrepaidPackErrorCode,
  type PrepaidPackProduct,
} from './prepaidPackProduct';

const COMMON_MESSAGES = {
  notConfigured: 'Payments are not configured',
  notFound: 'That payment could not be found',
  notPaid: 'That payment has not completed',
} as const;

/** The packs on sale for a product, as the wire shape every pack list answers with. */
export async function listPrepaidPacks(product: PrepaidPackProduct, env: Env | undefined, db: Db): Promise<readonly PrepaidPack[]> {
  return product.packs(env, db);
}

/** The pack a product sells under `packId`: a listed one, else one the product resolves itself. */
export async function findPrepaidPack(product: PrepaidPackProduct, env: Env | undefined, db: Db, packId: string): Promise<PrepaidPack | null> {
  const listed = (await product.packs(env, db)).find((candidate) => candidate.id === packId);
  return listed ?? product.resolvePack?.(packId) ?? null;
}

export interface PackCheckout {
  checkoutUrl: string;
  sessionId: string;
}

export async function startPrepaidPack(db: Db, env: Env, product: PrepaidPackProduct, ctx: PackStartContext): Promise<PackCheckout> {
  const pack = await findPrepaidPack(product, env, db, ctx.packId);
  if (!pack) throw new PrepaidPackError(product.wording.packMissing, 404, 'pack_not_found');
  const urls = product.returnUrls(env, ctx);
  await product.hooks?.starting?.(db, env, ctx, pack);

  const session = await startCheckout(env, {
    notConfigured: () => new PrepaidPackError(COMMON_MESSAGES.notConfigured, product.paymentsUnavailableStatus, 'payments_unavailable'),
    key: product.checkoutKey(ctx.tenantId, pack.id, ctx.now),
    daily: product.keyDaily,
    now: ctx.now,
    open: (provider, idempotencyKey) => provider.createOneTimeCheckoutSession({
      amountCents: pack.amountCents,
      currency: 'USD',
      productName: product.productName(pack),
      billingEmail: ctx.billingEmail ?? null,
      successUrl: urls.successUrl,
      cancelUrl: urls.cancelUrl,
      metadata: {
        purchaseKind: product.kind,
        tenantId: String(ctx.tenantId),
        packId: pack.id,
        amountCents: String(pack.amountCents),
        ...product.metadata?.(ctx, pack),
      },
      idempotencyKey,
      ...(product.savesCardForOffSession ? { saveCardForOffSession: true } : {}),
    }),
  });

  await product.hooks?.started?.(db, env, ctx, pack, session);
  return { checkoutUrl: session.checkoutUrl, sessionId: session.sessionId };
}

export interface PackCompletion {
  /** False when this payment had already been credited (a refresh, a retried webhook). */
  applied: boolean;
  /** Units of the wallet's denomination the pack grants. */
  credited: number;
  /** The wallet's balance after. */
  balance: number;
}

export async function completePrepaidPack(
  db: Db,
  env: Env,
  product: PrepaidPackProduct,
  input: { tenantId: number; checkoutSessionId: string; now?: Date },
): Promise<PackCompletion> {
  const messages = {
    ...COMMON_MESSAGES,
    wrongKind: product.wording.wrongKind,
    notYours: product.wording.notYours,
  };
  const codeOf: Record<string, PrepaidPackErrorCode> = {
    [messages.notConfigured]: 'payments_unavailable',
    [messages.notFound]: 'payment_not_found',
    [messages.notPaid]: 'payment_not_paid',
    [messages.wrongKind]: 'payment_wrong_kind',
    [messages.notYours]: 'payment_not_yours',
    [product.wording.notCovered]: 'payment_short',
  };
  const refuse = (message: string, status: 400 | 403 | 404) => {
    const unconfigured = message === messages.notConfigured;
    return new PrepaidPackError(message, unconfigured ? product.paymentsUnavailableStatus : status, codeOf[message] ?? 'payment_not_found');
  };

  const verified = await verifyPaidCheckout(env, {
    checkoutSessionId: input.checkoutSessionId,
    purchaseKind: product.kind,
    // The check that stops one workspace's paid session crediting another's wallet.
    owner: { tenantId: input.tenantId },
    messages,
    refuse,
  });

  const pack = await findPrepaidPack(product, env, db, verified.metadata.packId ?? '');
  if (!pack) throw new PrepaidPackError(product.wording.packGone, 404, 'pack_not_found');
  // What the processor captured has to cover the pack — otherwise a buyer can open
  // checkout at one price and complete it after the price changed.
  assertCovers(verified, pack.amountCents, product.wording.notCovered, refuse);

  const settlement: PackSettlement = { tenantId: input.tenantId, checkoutSessionId: input.checkoutSessionId, pack, verified };
  const state = (await product.hooks?.beforeCredit?.(db, env, settlement)) ?? {};

  const now = input.now ?? new Date();
  const applied = await product.wallet.credit(db, env, {
    tenantId: input.tenantId,
    amount: pack.units,
    reference: product.creditReference({ checkoutSessionId: input.checkoutSessionId, paymentRef: verified.paymentRef }),
    memo: product.memo(pack),
    metadata: { packId: pack.id, paymentRef: verified.paymentRef, kind: product.grantKind },
    expiresAt: product.expiryMonths === null ? null : addUtcMonths(now, product.expiryMonths),
  });
  if (applied) await product.hooks?.credited?.(db, env, settlement, state);

  return { applied, credited: pack.units, balance: await product.wallet.balance(db, env, input.tenantId) };
}

/**
 * The `ONE_OFF_SETTLERS` row of a product: the webhook door of {@link completePrepaidPack}.
 * Null when the signed metadata names no tenant (unretryable — acknowledged), otherwise
 * whether the credit applied.
 */
export function prepaidPackSettler(product: PrepaidPackProduct) {
  return async (
    db: Db,
    env: Env,
    settlement: { checkoutSessionId: string; tenantId?: number; metadata: Record<string, string> },
  ): Promise<boolean | null> => {
    const tenantId = settlement.tenantId ?? signedTenantId(settlement.metadata, 'tenantId');
    if (!tenantId) return null;
    return (await completePrepaidPack(db, env, product, { tenantId, checkoutSessionId: settlement.checkoutSessionId })).applied;
  };
}
