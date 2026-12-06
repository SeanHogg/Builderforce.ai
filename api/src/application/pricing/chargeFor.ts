/**
 * `chargeFor(call, account)` — THE one charge rule, computed once per call, pure.
 *
 * It returns the charge LINES for a call: which wallet, how many whole minor units, and why.
 * The in-app credit debit and the BYO service fee are lines of this function today; the API
 * price card (Phase 7) adds its `api_usd` lines to the `api` entry of {@link CHARGE_RULES}
 * without touching a caller. No route computes a price itself.
 *
 * The rules are DATA keyed by surface — a rule is a function from the call and the account
 * to a line or nothing — so a new kind of charge is one entry, never a new branch.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import { byoServiceFee, creditsForContainerMinutes, creditsForVendorCostMillicents } from './apiPriceCard';
import { apiModelLines, type ApiCallFacts } from './apiCharge';

export type ChargeWallet = 'credits' | 'api_usd';
export type ChargeReason = 'tokens' | 'request_fee' | 'byo_service_fee' | 'savings_share' | 'container_minutes';
export type ChargeSurface = 'app' | 'api';

export interface ChargeLine {
  wallet: ChargeWallet;
  /** Whole minor units of the wallet (credits, or `api_usd` minor units). Always above zero. */
  amountMinor: number;
  reason: ChargeReason;
}

/** One model call, as recorded: the billed vendor cost and who funded the tokens. */
export interface ModelCharge {
  kind: 'model';
  surface: ChargeSurface;
  /** The cost recorded on the usage row (0 for a BYO or free-tier call). */
  vendorCostMillicents: number;
  /** The tenant's own provider account served it (`byo` on the usage row). */
  byoFunded: boolean;
  /** Served by Auto — a free vendor tier. Charged nothing whatever the recorded cost says. */
  freeRoute: boolean;
  /** An own-machine call (on-prem / VSIX) is outside the platform fee. */
  ownMachine?: boolean;
  /** The API surface's facts (volume tier, router baseline, caller error); required on `surface: 'api'`. */
  api?: ApiCallFacts;
}

/** Container time past the plan's allowance. */
export interface ContainerCharge {
  kind: 'container_minutes';
  surface: ChargeSurface;
  /** Minutes beyond the allowance — already net of it. */
  overageMinutes: number;
}

export type ChargeCall = ModelCharge | ContainerCharge;

export interface ChargeAccount {
  plan: PlanTier;
}

type ChargeRule = (call: ChargeCall, account: ChargeAccount) => ChargeLine | readonly ChargeLine[] | null;

const tokensRule: ChargeRule = (call) => {
  if (call.kind !== 'model' || call.byoFunded || call.freeRoute) return null;
  const amountMinor = creditsForVendorCostMillicents(call.vendorCostMillicents);
  return amountMinor > 0 ? { wallet: 'credits', amountMinor, reason: 'tokens' } : null;
};

const byoServiceFeeRule: ChargeRule = (call, account) => {
  if (call.kind !== 'model' || !call.byoFunded || call.ownMachine) return null;
  const amountMinor = byoServiceFee(account.plan);
  return amountMinor > 0 ? { wallet: 'credits', amountMinor, reason: 'byo_service_fee' } : null;
};

const containerMinutesRule: ChargeRule = (call) => {
  if (call.kind !== 'container_minutes') return null;
  const amountMinor = creditsForContainerMinutes(call.overageMinutes);
  return amountMinor > 0 ? { wallet: 'credits', amountMinor, reason: 'container_minutes' } : null;
};

/** The API price card's `api_usd` lines — tokens at billed cost, request fee, savings share (`apiCharge.ts`). */
const apiModelRule: ChargeRule = (call, account) => {
  if (call.kind !== 'model' || !call.api) return null;
  return apiModelLines({
    plan: account.plan,
    vendorCostMillicents: call.vendorCostMillicents,
    byoFunded: call.byoFunded,
    freeRoute: call.freeRoute,
    api: call.api,
  }).map((line): ChargeLine => ({ wallet: 'api_usd', amountMinor: line.amountMinor, reason: line.reason }));
};

/** The rules of each surface: a new kind of charge is one entry here, never a new branch. */
export const CHARGE_RULES: Readonly<Record<ChargeSurface, readonly ChargeRule[]>> = {
  app: [tokensRule, byoServiceFeeRule, containerMinutesRule],
  api: [apiModelRule],
};

/** The lines a call is charged, in rule order; empty when it costs the account nothing. */
export function chargeFor(call: ChargeCall, account: ChargeAccount): ChargeLine[] {
  const lines: ChargeLine[] = [];
  for (const rule of CHARGE_RULES[call.surface]) {
    const result = rule(call, account);
    if (!result) continue;
    if (Array.isArray(result)) lines.push(...result);
    else lines.push(result as ChargeLine);
  }
  return lines;
}

/** The cents a set of lines takes from the `api_usd` wallet. */
export function apiUsdOf(lines: readonly ChargeLine[]): number {
  return lines.reduce((sum, line) => (line.wallet === 'api_usd' ? sum + line.amountMinor : sum), 0);
}

/** The credits a set of lines takes from the credits wallet. */
export function creditsOf(lines: readonly ChargeLine[]): number {
  return lines.reduce((sum, line) => (line.wallet === 'credits' ? sum + line.amountMinor : sum), 0);
}
