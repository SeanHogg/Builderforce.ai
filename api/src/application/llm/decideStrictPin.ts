/**
 * decideStrictPin — THE strict-pin decision (pipeline-bench D4): whether a run's model is a HARD pin, and the model it pins.
 * One function for every surface: the cloud run's pick (`pickCloudModel`, called by `runtime/cloudRunHost`) and the on-prem
 * dispatch's `modelStrict` stamp (`runtime/dispatchStrictPin` — the pinned-host dispatch, the broadcast and the failover
 * re-delivery) both call it, over inputs derived the same way (`runtime/strictPinInputs`).
 *
 * Precedence:
 *  1. a project Evermind head that clears the coding gate and can call tools (`resolveEvermindCodingPin` → `pinned`) is strict;
 *  2. otherwise {@link honouredStrictPin} answers, handed the Evermind gate's answer (`evermindCoding`), the tenant's connected
 *     BYO vendors and registered models, the superadmin flag and the premium entitlement.
 * `undefined` means soft: the caller seeds its own selection (the cloud's soft seed, the on-prem host's own routing).
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import type { EffectivePlan } from '../../domain/tenant/effectivePlan';
import { isEvermindModelId } from './evermindCodingGate';
import type { EvermindCodingPin } from './evermindCodingPin';
import { canonicalModelId, explicitModelPreemptsByo, isDispatchableSeed } from './modelPool';
import type { PickCloudModelOptions } from './pickCloudModel';
import { isPremiumModelSelection } from './proxyPlanRouting';
import { vendorForModel } from './vendors';
import { pinsPaidModel } from '../credits/paidPin';

/** The tenant half of the decision's inputs: plan, entitlement and what the tenant connected. Plain data (cacheable). */
export interface StrictPinTenantInputs {
  effectivePlan: EffectivePlan;
  premiumOverride: boolean;
  premiumEntitled: boolean;
  isSuperadmin: boolean;
  /** The dispatch vendor ids the tenant's own resolved credentials serve (`byoVendorIdsFromCredentials`). */
  byoVendors: readonly string[];
  /** The tenant's registered model refs (OpenRouter connections, selected provider models). */
  registeredModels: readonly string[];
  /** `CreditPolicy.autoOnly`: the tenant cannot fund a paid model, so a pin of one is not honoured. Absent = funded. */
  autoOnly?: boolean;
}

/** Everything {@link decideStrictPin} reads. */
export interface StrictPinInputs {
  tenant: StrictPinTenantInputs;
  /** The Evermind coding gate's answer for the run model (`{}` when it is not an `evermind/` route). */
  evermind: EvermindCodingPin;
}

/** The model the run hard-pins, or `undefined` when its model (if any) is a soft seed. */
export function decideStrictPin(model: string | undefined, inputs: StrictPinInputs): string | undefined {
  const { tenant, evermind } = inputs;
  if (evermind.pinned) return evermind.pinned;
  return honouredStrictPin(model, tenant.effectivePlan, tenant.premiumOverride, {
    ...(evermind.evermindCoding ? { evermindCoding: evermind.evermindCoding } : {}),
    byoVendors: new Set(tenant.byoVendors),
    registeredModels: tenant.registeredModels,
    isSuperadmin: tenant.isSuperadmin,
    premiumEntitled: tenant.premiumEntitled,
    ...(tenant.autoOnly ? { autoOnly: true } : {}),
  });
}

/** The inputs {@link honouredStrictPin} reads: who the caller is, what the tenant connected and the credit route. */
export type StrictPinOptions = Pick<PickCloudModelOptions, 'evermindCoding' | 'byoVendors' | 'registeredModels' | 'isSuperadmin' | 'premiumEntitled' | 'autoOnly'>;

/**
 * The explicit-pick half of {@link decideStrictPin}: the model an explicit pick is HARD-pinned to, or `undefined` when the
 * pick is not honoured as a pin (absent, an unqualified Evermind head, shadowed by a connected BYO account, a free plan's pick
 * of a model it may not choose, an un-entitled premium id, or an id nothing can dispatch). Read only through
 * {@link decideStrictPin}, after the qualified-Evermind-head precedence.
 */
export function honouredStrictPin(
  explicitRaw: string | undefined,
  effectivePlan: EffectivePlan,
  premiumOverride = false,
  opts?: StrictPinOptions,
): string | undefined {
  // The pin arrives from DURABLE STATE (an agent's `base_model`, a lane default, a
  // compile-run config) that may predate a vendor version bump, so rewrite it through
  // the supersession map before ANY gate reads it. Doing it here rather than at each
  // gate keeps `isKnownModel`, `vendorForModel`, the free-plan BYO check and the pin
  // this function RETURNS (which is then written onto the execution row) all agreeing
  // on one id — a stale id would otherwise fail `isKnownModel` and silently drop the
  // run back to the plan default with no signal that the pin was the problem.
  const canonical = canonicalModelId(explicitRaw) || undefined;
  // Evermind coding gate: an `evermind/<ref>` pin serves this (coding) run only when
  // the caller resolved it as qualified. Otherwise treat the run as unpinned, so it
  // falls through to the normal coding selection below exactly as a missing pin would.
  const explicit = isEvermindModelId(canonical)
    && !(opts?.evermindCoding?.qualified === true && opts.evermindCoding.model === canonical)
    ? undefined
    : canonical;
  // An explicit pin is honored (strict) ONLY when it PREEMPTS the connected-BYO seed
  // (shared rule — see explicitModelPreemptsByo): nothing connected, or the pin is on
  // the tenant's OWN account. A non-BYO pin while an account is connected (e.g. a
  // default agent base model of a Cloudflare Qwen id) does NOT shadow it — the connected flagship
  // leads instead. Within the honored branch the free-plan gate still applies: a free
  // tenant may pin ONLY a model their own connected provider serves; paid / premium /
  // override may pin anything.
  const explicitIsRegistered = !!explicit && !!opts?.registeredModels?.includes(explicit.trim());
  const explicitIsByo = !!explicit && (!!opts?.byoVendors?.has(vendorForModel(explicit.trim())) || explicitIsRegistered);
  if (explicitModelPreemptsByo(explicit, opts?.byoVendors, opts?.registeredModels)) {
    // A superadmin is folded in alongside the comped override: both mean "this caller
    // is not the one the paywall exists for". Without it a superadmin on a free plan
    // with no override and no BYO silently auto-routed to the free coding pool — and
    // because a cloud run shows no paywall, there was nothing anywhere saying why.
    const canChooseModel = premiumOverride || opts?.isSuperadmin === true
      || isPaidPlan(effectivePlan) || explicitIsByo;
    // A PREMIUM pin (paid OpenRouter model off the plan pool) additionally needs the
    // card-validated entitlement — a cloud run never passes the route's premium gate,
    // so it is enforced here or nowhere. Un-entitled → ignore the pin and use the
    // plan's coding default (same shape as the free-plan gate: a background run
    // degrades to a model it may use rather than failing).
    const isPremiumPin = !explicitIsByo && isPremiumModelSelection(explicit, effectivePlan, premiumOverride);
    const premiumBlocked = isPremiumPin
      && opts?.premiumEntitled !== true && opts?.isSuperadmin !== true;
    // `isDispatchableSeed` guards against strict-pinning a typo'd/retired id (which
    // would 503 with no failover). It reads the catalog through the vendor prefix, so a
    // connected provider's own route (`direct/qwen/qwen3.8-max`) counts — the bare-index
    // `isKnownModel` never matched a prefixed id, which silently dropped EVERY direct BYO
    // pin back to the soft seed. A PREMIUM id is off our curated catalog BY DEFINITION —
    // it's the paid OpenRouter long tail — so that guard would reject every premium pin
    // and silently drop the run back to the plan default. An ENTITLED premium pin is
    // therefore honoured on its own: it came from the OpenRouter-catalog-driven picker,
    // and dispatch resolves a bare `<org>/<slug>` to the OpenRouter vendor. A REGISTERED
    // ref (an OpenRouter connection model or a provider's selected model) is honoured
    // because the tenant put it on their own list.
    const pinnable = explicitIsRegistered || isDispatchableSeed(explicit as string) || (isPremiumPin && !premiumBlocked);
    // THE credit policy: a tenant routed Auto (Free, or a paid / comped plan at zero
    // credits) may not pin an operator-funded paid model — the gateway refuses that pin
    // with 402 `ai_credits_exhausted`. A background run has no refusal to show, so it
    // degrades the way an un-entitled premium pin does: the pin is ignored and the run
    // takes its (free) soft seed. Same rule as the gateway (`pinsPaidModel`).
    const paidPinBlocked = opts?.autoOnly === true
      && pinsPaidModel((explicit as string).trim(), { premiumSelected: isPremiumPin, pinnedByoModel: explicitIsByo });
    if (canChooseModel && !premiumBlocked && !paidPinBlocked && pinnable) return (explicit as string).trim();
  }
  return undefined;
}
