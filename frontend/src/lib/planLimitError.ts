/**
 * Structured errors thrown on HTTP 402.
 *
 * 402 means "payment required", and the platform now has TWO reasons to say it:
 *
 *   • a PLAN LIMIT — `{ error, upgradeRequired: true, currentPlan }`. The answer
 *     is an upgrade, and the UI shows the upgrade modal.
 *   • a PURCHASE REQUIRED — `{ error, checkoutRequired: true, priceCents }`,
 *     raised by the marketplace-agent hire gate. The answer is a one-off
 *     checkout for THIS item; upgrading the plan would not help and offering it
 *     would be a lie about what the workspace has to do next.
 *
 * They are separate classes rather than one with a flag so `isPlanLimitError`
 * keeps its exact old meaning: every existing caller narrows to the upgrade
 * modal, and none of them starts showing it for a purchase.
 */

import { isPlanLimitCode, type PlanLimitAction, type PlanLimitUnit } from '@builderforce/spend-contract';

export type UpgradeTargetPlan = 'pro' | 'teams';

/** The plan to offer someone on `currentPlan`: Teams once they are on Pro, Pro otherwise. */
export function planAfter(currentPlan: string | undefined): UpgradeTargetPlan {
  return currentPlan === 'pro' ? 'teams' : 'pro';
}

/** The server's one upgrade-required envelope (`domain/tenant/paymentRequired`). */
export interface PlanLimitPayload {
  error: string;
  upgradeRequired?: boolean;
  /** Which gate refused — a feature gate, a plan limit, a quota. */
  code?: string;
  currentPlan?: string;
  /** The plan that unlocks what was refused, when one specific plan does. */
  requiredPlan?: string;
  feature?: string;
  /** The refusal contract's fields (`PlanLimitRefusal`), present when `code` is a `PlanLimitCode`. */
  plan?: string;
  used?: number;
  limit?: number;
  unit?: PlanLimitUnit;
  resetsAt?: string;
  actions?: PlanLimitAction[];
}

export class PlanLimitError extends Error {
  readonly used: number | undefined;
  readonly limit: number | undefined;
  readonly unit: PlanLimitUnit | undefined;
  readonly resetsAt: string | undefined;
  /** What the wall offers; empty for a legacy refusal (the wall then offers Upgrade). */
  readonly actions: readonly PlanLimitAction[];
  readonly currentPlan: string;
  readonly upgradeRequired: true;
  readonly code: string | undefined;
  /** Only a plan a person can upgrade TO; a `free` requirement is not a target. */
  readonly requiredPlan: UpgradeTargetPlan | undefined;
  readonly feature: string | undefined;

  constructor(payload: PlanLimitPayload) {
    super(payload.error || 'Plan limit reached');
    this.name = 'PlanLimitError';
    this.currentPlan = payload.currentPlan ?? payload.plan ?? 'free';
    this.used = payload.used;
    this.limit = payload.limit;
    this.unit = payload.unit;
    this.resetsAt = payload.resetsAt;
    this.actions = Array.isArray(payload.actions) ? payload.actions : [];
    this.upgradeRequired = true;
    this.code = payload.code;
    this.requiredPlan = payload.requiredPlan === 'pro' || payload.requiredPlan === 'teams' ? payload.requiredPlan : undefined;
    this.feature = payload.feature;
  }
}

export function isPlanLimitError(e: unknown): e is PlanLimitError {
  return e instanceof PlanLimitError;
}

/**
 * A one-off purchase the caller has not made — the marketplace-agent hire gate.
 *
 * Carries the PRICE, because the only useful next step is "pay this", and a
 * component that had to re-fetch the agent to learn what it costs would show a
 * price that could differ from the one the gate refused against.
 */
export interface PurchaseRequiredPayload {
  error: string;
  checkoutRequired?: boolean;
  priceCents?: number;
  /** Set when the thing refused IS a marketplace listing (a priced kanban template):
   *  the slug `POST /api/creation-listings/:slug/checkout` starts a checkout for. */
  listingSlug?: string;
  listingName?: string;
}

export class PurchaseRequiredError extends Error {
  readonly priceCents: number;
  readonly checkoutRequired: true;
  readonly listingSlug: string | undefined;
  readonly listingName: string | undefined;

  constructor(payload: PurchaseRequiredPayload) {
    super(payload.error || 'Purchase required');
    this.name = 'PurchaseRequiredError';
    this.priceCents = payload.priceCents ?? 0;
    this.checkoutRequired = true;
    this.listingSlug = payload.listingSlug;
    this.listingName = payload.listingName;
  }
}

export function isPurchaseRequiredError(e: unknown): e is PurchaseRequiredError {
  return e instanceof PurchaseRequiredError;
}

/**
 * Parse a 402 response body into the error that matches WHY it was refused.
 * Safe on non-JSON bodies — an unparseable 402 falls back to the plan-limit
 * reading, which is what every 402 meant before checkout gates existed.
 */
export async function planLimitErrorFromResponse(
  res: Response,
): Promise<PlanLimitError | PurchaseRequiredError> {
  let body: PlanLimitPayload & PurchaseRequiredPayload;
  try {
    body = await res.json() ?? {};
  } catch (cause) {
    return Object.defineProperty(new PlanLimitError({ error: '' }), 'cause', { value: cause });
  }
  if (body.checkoutRequired) return new PurchaseRequiredError(body);
  const refusal = new PlanLimitError(body);
  // The API client's interception: a 402 carrying a `PlanLimitCode` opens the ONE wall, wherever it
  // was raised. Callers that catch it may open it again — the store is idempotent per error.
  if (isPlanLimitCode(refusal.code)) openPlanLimitWall(refusal);
  return refusal;
}

/**
 * The ONE plan-limit wall's state: which refusal is showing, and what to do when it closes.
 *
 * A module store rather than React context because its first writer is not a component: the API
 * client's 402 interception (`planLimitErrorFromResponse`) opens the wall from outside the tree,
 * and `usePlanLimitWall` opens it from a component that caught the same error. Opening the error
 * that is already showing changes nothing, so both paths can fire without a second panel.
 */
export interface PlanLimitWallState {
  error: PlanLimitError;
  /** Runs once when the person dismisses the wall (a redirect the opener wanted after it). */
  onClose?: () => void;
}

let current: PlanLimitWallState | null = null;
const listeners = new Set<() => void>();

function publish(next: PlanLimitWallState | null): void {
  current = next;
  listeners.forEach((listener) => listener());
}

export function openPlanLimitWall(error: PlanLimitError, onClose?: () => void): void {
  if (current?.error === error) {
    if (onClose) publish({ error, onClose });
    return;
  }
  publish({ error, onClose });
}

export function closePlanLimitWall(): void {
  const closing = current;
  if (!closing) return;
  publish(null);
  closing.onClose?.();
}

export function subscribePlanLimitWall(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function planLimitWallSnapshot(): PlanLimitWallState | null {
  return current;
}
