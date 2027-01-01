/**
 * The candidate chain a completion request WOULD walk — split out of `proxyCompletion.ts`
 * so the dispatching path and a no-call preview read the SAME composition.
 *
 *   `callerModelOf` — the request's model hint, rewritten to its live successor.
 *   `planRoute`     — seed composition → cooldown prefetch → candidate chain (+ exclusions).
 *   `previewRoute`  — the models the request would try, in order, without dispatching
 *                     (a strict pin is its single model). Used to price a call BEFORE it is
 *                     made (PRD 38 §3.1 confirm chip) — cooldown reads only, no model call.
 */

import { canonicalModelId, resolveStrictPin } from './modelPool';
import { buildCandidateChain, composeCompletionSeed, loadSeedCooldowns } from './proxySeed';
import type { CooledModelInfo } from './byoCooldown';
import { applyExcludedModels } from './requestFit';
import { orderedByo } from '@builderforce/model-catalog';
import { vendorForModel, type VendorId } from './vendors';
import type { ProxyRuntime } from './proxyConfig';
import type { ChatCompletionRequest } from './proxyTypes';
import type { CompleteOptions } from './proxyCompletion';
import { routingRandom } from '@builderforce/learned-routing';
import { diversifyGuestRoute, guestPool } from '../guest/guestModelOrder';

/**
 * Rewrite a superseded pin to its live successor BEFORE anything reads it. `body.model` is
 * whatever the caller had stored (an agent base_model, a lane default, an SDK pin), and that
 * can be months old; a retired id must never reach dispatch or be filtered out of the BYO
 * seed as "not dispatchable".
 */
export function callerModelOf(body: ChatCompletionRequest): unknown {
  const raw = (body as { model?: unknown }).model;
  return typeof raw === 'string' && raw.trim() ? canonicalModelId(raw) : raw;
}

export interface RoutePlan {
  seed: readonly string[];
  seedHead: readonly string[];
  /** The seed's head (caller pin OR the strongest connected flagship): bypasses vendor cooldown. */
  pinnedHint: string | undefined;
  cooledSet: Set<string>;
  cooledVendors: Set<VendorId>;
  candidates: string[];
  /** The chain BEFORE the first-account gate cut it (PRD 51 D3), so a failure can say it was cut. */
  fullChainLength: number;
  /** Tenant-cooled BYO models observed at seed composition — response metadata. */
  cooled: CooledModelInfo[];
}

/**
 * PRD 51 D3: a `byo_pool` turn whose person has not opted into rotation (`opts.byoNoRotation`) walks
 * only the FIRST connected account of the chain; the rest of the chain is never tried. Any other turn
 * keeps its whole chain.
 */
export function firstAccountOnly(chain: string[], body: ChatCompletionRequest, opts?: CompleteOptions): string[] {
  return rotationGated(body, opts) ? chain.slice(0, 1) : chain;
}

/** True when the first-account gate (PRD 51 D3) applies to this turn. */
export function rotationGated(body: ChatCompletionRequest, opts?: CompleteOptions): boolean {
  return Boolean(opts?.byoNoRotation) && body.routingMode === 'byo_pool';
}

export async function planRoute(
  rt: ProxyRuntime,
  body: ChatCompletionRequest,
  callerModel: unknown,
  opts?: CompleteOptions,
): Promise<RoutePlan> {
  const { seed: rawSeed, seedHead: rawHead, cooled, ownTenantModels } = await composeCompletionSeed(rt, body, callerModel, opts);
  const vendors = body.routingMode === 'byo_pool' ? opts?.byoVendors : undefined;
  // Apply the restriction both before cooldown recovery and after candidate expansion.
  const restrict = (models: readonly string[]) => vendors ? orderedByo(models, vendors, vendorForModel) : [...models];
  const ordered = restrict(rawSeed);
  const seedHead = restrict(rawHead);
  const guest = opts?.guestTurn && !seedHead.length
    ? guestPool(ordered, body, rt.cfg.random ?? routingRandom, rt.funding.vendorEnv())
    : undefined;
  const [cooledSet, cooledVendors] = await loadSeedCooldowns(rt, guest?.seed ?? ordered);
  const seed = guest ? diversifyGuestRoute(guest.seed, guest.readyCount, cooledSet, cooledVendors) : ordered;
  // Pinned hint bypasses vendor-level cooldown so a caller-explicit paid model gets tried
  // even when the same vendor's free key has 429'd into vendor cooldown; per-model cooldown
  // still applies. The seed's head (pin OR strongest connected flagship) is the cascade HEAD
  // so a deliberately-seeded connected account leads verbatim (see composeFreeCappedCascade).
  const pinnedHint = seedHead.length > 0 ? seedHead[0] : undefined;
  const chain = restrict(applyExcludedModels(
    buildCandidateChain(rt, seed, cooledSet, cooledVendors, pinnedHint, seedHead, ownTenantModels),
    body.excludeModels,
  ));
  if (!rotationGated(body, opts)) {
    return { seed, seedHead, pinnedHint, cooledSet, cooledVendors, candidates: chain, fullChainLength: chain.length, cooled };
  }
  // PRD 51 D3: the first account is the head of the chain BEFORE cooldown drops anything. If that
  // account is cooled it is simply absent from `chain`; the second account must NOT take its place,
  // so the cut is applied to the uncooled chain and then intersected with what is still available.
  const uncooledChain = restrict(applyExcludedModels(
    buildCandidateChain(rt, seed, new Set<string>(), new Set<VendorId>(), pinnedHint, seedHead, ownTenantModels),
    body.excludeModels,
  ));
  const candidates = firstAccountOnly(uncooledChain, body, opts).filter((m) => chain.includes(m));
  return { seed, seedHead, pinnedHint, cooledSet, cooledVendors, candidates, fullChainLength: uncooledChain.length, cooled };
}

/** The models `body` would try, first to last, without dispatching anything. */
export async function previewRoute(rt: ProxyRuntime, body: ChatCompletionRequest, opts?: CompleteOptions): Promise<string[]> {
  const callerModel = callerModelOf(body);
  if (resolveStrictPin(body as { model?: unknown; modelStrict?: unknown; strict?: unknown })) return [callerModel as string];
  return (await planRoute(rt, body, callerModel, opts)).candidates;
}
