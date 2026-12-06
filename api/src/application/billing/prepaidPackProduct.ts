/**
 * THE SHAPE OF A PREPAID-PACK PRODUCT — what one wallet's "buy a pack" is, as DATA.
 *
 * Communications credit, Spawn tokens and session-replay recordings are the same
 * purchase: a fixed pack is bought by one-off hosted checkout, the session is read
 * back from the processor, and only then does the wallet gain the pack's units. Each
 * used to carry its own catalog and its own start / complete flow. The flow is now
 * `prepaidPacks.ts`, once; a product is one entry here describing what differs — its
 * wallet, its packs, its words, its return URLs and (rarely) a hook around the credit.
 *
 * A product's unit is the wallet's own denomination (cents for comms, model tokens for
 * Spawn, recordings for replay). Moving a product to another denomination or changing
 * what a pack grants is a change to its entry, never to the flow.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { VerifiedCheckout } from '../finance/verifiedCheckout';
import type { PrepaidBalance } from '../kernel/prepaidBalance';
import { StatusError } from '../../domain/shared/errors';
import { centsToDecimalString } from '../../domain/shared/money';

/** One pack on sale: charged `amountCents` USD, credits `units` of the wallet's denomination. */
export interface PrepaidPack {
  id: string;
  amountCents: number;
  units: number;
}

/** Two-decimal dollars — the money half of a checkout line or ledger memo. */
export const formatUsdCents = (cents: number): string => `$${centsToDecimalString(cents)}`;

/** The refusal vocabulary every pack purchase shares; clients translate the `code`. */
export type PrepaidPackErrorCode =
  | 'pack_not_found'
  | 'payments_unavailable'
  | 'payment_not_found'
  | 'payment_not_paid'
  | 'payment_wrong_kind'
  | 'payment_not_yours'
  | 'payment_short'
  | 'invalid_return_url';

export class PrepaidPackError extends StatusError<400 | 403 | 404 | 503> {
  constructor(message: string, status: 400 | 403 | 404 | 503, readonly code: PrepaidPackErrorCode) {
    super(message, status);
    this.name = 'PrepaidPackError';
  }
}

/** Who is buying, and where the checkout should come back to. */
export interface PackStartContext {
  tenantId: number;
  /** The member pressing Buy; null for a link a billing contact is emailed. */
  userId: string | null;
  packId: string;
  billingEmail?: string | null;
  /** The app's origin. */
  appUrl: string;
  /** Where to return, in the product's own terms (a Spawn parent link, an Insights page URL). */
  returnTo?: unknown;
  now?: Date;
}

/** The refusal wording of one product. The machine is shared; the vocabulary is the domain's. */
export interface PackWording {
  wrongKind: string;
  notYours: string;
  packMissing: string;
  packGone: string;
  notCovered: string;
}

/** What a hook sees about a pack purchase that has been verified with the processor. */
export interface PackSettlement {
  tenantId: number;
  checkoutSessionId: string;
  pack: PrepaidPack;
  verified: VerifiedCheckout;
}

export interface PrepaidPackHooks {
  /** Before the checkout opens (after the pack and return URLs are valid): a precondition or a trace. */
  starting?(db: Db, env: Env, ctx: PackStartContext, pack: PrepaidPack): Promise<void>;
  /** After the session exists. */
  started?(db: Db, env: Env, ctx: PackStartContext, pack: PrepaidPack, session: { sessionId: string }): Promise<void>;
  /** After the payment verified, before the credit. Whatever it returns is handed to `credited`. */
  beforeCredit?(db: Db, env: Env, settlement: PackSettlement): Promise<Record<string, unknown> | void>;
  /** After a credit that APPLIED (never on a replay). */
  credited?(db: Db, env: Env, settlement: PackSettlement, state: Record<string, unknown>): Promise<void>;
}

export interface PrepaidPackProduct {
  /** The `purchaseKind` stamped on the session: this product's name for itself, and its `ONE_OFF_SETTLERS` key. */
  kind: string;
  wallet: PrepaidBalance;
  /** The packs on sale now — static data, or a published listing read from the database. */
  packs(env: Env | undefined, db: Db): Promise<readonly PrepaidPack[]> | readonly PrepaidPack[];
  /** Months until a credited pack lapses; null = it never does. */
  expiryMonths: number | null;
  /** The ledger `metadata.kind` the credit is stamped with. */
  grantKind: 'topup' | 'pack';
  /** 400 or 503 when the deployment has no payment key (each product's clients already expect one). */
  paymentsUnavailableStatus: 400 | 503;
  wording: PackWording;
  productName(pack: PrepaidPack): string;
  /** The ledger memo of the credit. */
  memo(pack: PrepaidPack): string;
  /** Where the processor sends the buyer; throws {@link PrepaidPackError} for a return it will not honour. */
  returnUrls(env: Env, ctx: PackStartContext): { successUrl: string; cancelUrl: string };
  /** Idempotency scope of an open session — same buyer + pack (+ the day, when `keyDaily`) = one checkout. */
  checkoutKey(tenantId: number, packId: string, now?: Date): string;
  keyDaily: boolean;
  /** The credit's idempotency key. Byte-stable per product: it is how history is recognised. */
  creditReference(session: { checkoutSessionId: string; paymentRef: string }): string;
  /** Extra signed metadata beside purchaseKind, tenantId, packId and amountCents. */
  metadata?(ctx: PackStartContext, pack: PrepaidPack): Record<string, string>;
  hooks?: PrepaidPackHooks;
  /**
   * A product whose buyer chooses the amount (an API top-up) resolves ANY pack id it accepts
   * here instead of listing it: null when the id names no pack. {@link packs} stays the
   * suggested sizes. The amount is still validated server-side, and `assertCovers` still
   * checks the capture against the resolved pack.
   */
  resolvePack?(packId: string): PrepaidPack | null;
  /** Ask the processor to keep the buyer's card for later off-session charges (API auto-reload). */
  savesCardForOffSession?: boolean;
  /** A full refund / lost dispute claws the pack back as a refund entry (the wallet may go negative). */
  reversesOnRefund?: boolean;
}
