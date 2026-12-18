/**
 * strictPinInputs — the ONE input-resolution seam of the strict-pin decision (`llm/decideStrictPin`), so the cloud run
 * (`cloudRunHost`) and the on-prem dispatch (`dispatchStrictPin`) hand it the same inputs:
 *  - the run model, with a `tenant_model:<slug>` ref expanded to its configured base model ({@link resolveRunModel});
 *  - the Evermind coding gate's answer over that model (`llm/evermindCodingPin`);
 *  - the tenant's plan, entitlement and connected accounts, derived by ONE pure function ({@link strictPinTenantInputs}) from
 *    the routing and credentials the cloud run resolves anyway.
 *
 * Cost: a dispatch needs only the tenant half's plain facts, but no narrow read gives them — the connected-vendor set is the
 * RESOLVED credential view (an expired subscription is not a connected vendor) and the premium entitlement needs the credit
 * balance. So the dispatch side reads them through the canonical read-through cache (L1 + L2) keyed by tenant, with a SHORT TTL:
 * provider, model-selection, plan and wallet writes are spread over many writers with no one write hook to invalidate on, so a
 * change reaches the dispatch decision within the TTL. The cached value carries no credential, only the derived facts.
 */
import { samplingOfOpenAiFields, type ModelSampling } from '@builderforce/agent-run';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { byoVendorIdsFromCredentials } from '../llm/byoVendorDerivation';
import type { StrictPinTenantInputs } from '../llm/decideStrictPin';
import { evermindCodingPinOf, resolveEvermindCodingPin, type EvermindCodingPin } from '../llm/evermindCodingPin';
import { resolveTenantLlmCredentials } from '../llm/resolveTenantLlmCredentials';
import type { ResolvedByoCredentials } from '../llm/tenantCredentialTypes';
import { resolveTenantModel } from '../llm/tenantModelService';
import { resolveCloudRouting, type CloudRouting } from './cloudAgent/routing';

/** How long a dispatch reuses a tenant's decision inputs (see the header: no single write hook to invalidate on). */
const TENANT_INPUTS_KV_TTL_SECONDS = 60;
const TENANT_INPUTS_L1_TTL_MS = 30_000;

/**
 * The model a run executes on: a `tenant_model:<slug>` ref expands to its configured base model (null base → no model, the
 * plan default), and the resolved tenant model is returned for its directives. Its stored sampling params (`temperature`,
 * `top_p`) are returned as the operator's `sampling`, which outranks the role table (D4) on the cloud run and on a host
 * delivery alike. Any other model is returned as given, with no sampling.
 */
export async function resolveRunModel(
  env: Env, db: Db, tenantId: number, model: string | undefined,
): Promise<{ model: string | undefined; tenantModel: Awaited<ReturnType<typeof resolveTenantModel>>; sampling?: ModelSampling }> {
  const tenantModel = await resolveTenantModel(env, db, tenantId, model);
  return {
    model: tenantModel ? (tenantModel.baseModel ?? undefined) : model,
    tenantModel,
    ...(tenantModel ? samplingOfOpenAiFields(tenantModel.params) : {}),
  };
}

/** The tenant half of the decision's inputs, from the routing and credentials a run resolved. Pure. */
export function strictPinTenantInputs(
  routing: Pick<CloudRouting, 'effectivePlan' | 'premiumOverride' | 'premiumEntitled' | 'isSuperadmin'>,
  creds: ResolvedByoCredentials & { registeredModels?: readonly string[] },
): StrictPinTenantInputs {
  return {
    effectivePlan: routing.effectivePlan,
    premiumOverride: routing.premiumOverride,
    premiumEntitled: routing.premiumEntitled,
    isSuperadmin: routing.isSuperadmin,
    byoVendors: [...byoVendorIdsFromCredentials(creds)],
    registeredModels: [...(creds.registeredModels ?? [])],
  };
}

/**
 * The tenant half for a dispatch, through the read-through cache (see the header for the TTL). Read only when the Evermind gate
 * did not pin the run model ({@link resolveDispatchEvermindPin}).
 */
export function resolveDispatchTenantInputs(env: Env, tenantId: number): Promise<StrictPinTenantInputs> {
  return getOrSetCached(
    env,
    `strict-pin-tenant-inputs:${tenantId}`,
    async () => {
      const [routing, creds] = await Promise.all([resolveCloudRouting(env, tenantId), resolveTenantLlmCredentials(env, tenantId)]);
      return strictPinTenantInputs(routing, creds);
    },
    { kvTtlSeconds: TENANT_INPUTS_KV_TTL_SECONDS, l1TtlMs: TENANT_INPUTS_L1_TTL_MS },
  );
}

/**
 * The run half of a dispatch's decision: the model it executes on (a `tenant_model:` ref expanded; absent ⇒ nothing to pin), the
 * operator's sampling and the tenant model's directives — all from ONE {@link resolveRunModel} call, never the tenant-keyed cache.
 */
export interface DispatchRunModel {
  model?: string;
  sampling?: ModelSampling;
  directives?: string;
}

/**
 * The dispatch's run half, resolved as the cloud run resolves it. Its own step so a caller whose later lookup fails still knows
 * the expanded base model (an unqualified Evermind base is dropped either way, DEFER-G033).
 */
export async function resolveDispatchRunModel(env: Env, db: Db, tenantId: number, model: string | undefined): Promise<DispatchRunModel> {
  const run = await resolveRunModel(env, db, tenantId, model);
  const directives = run.tenantModel?.directives;
  return { ...(run.model ? { model: run.model } : {}), ...(run.sampling ? { sampling: run.sampling } : {}), ...(directives ? { directives } : {}) };
}

/**
 * The Evermind coding gate's answer over a dispatch's (expanded) run model — the decision's first precedence, which reads no
 * tenant fact. Asked first and on its own, so a head it pins is decided without the tenant lookup (whose failure then cannot drop
 * it) and costs no tenant read. Only asked when the run has a model.
 *
 * `qualifiedEvermindHead` is a project Evermind head the caller already resolved through the coding gate
 * (`startDispatchedExecution`, `purpose: 'coding'`): when it is the run model, the gate's answer is taken as given rather than
 * asked again.
 */
export async function resolveDispatchEvermindPin(
  env: Env, db: Db, tenantId: number, runModel: string, opts: { qualifiedEvermindHead?: string } = {},
): Promise<EvermindCodingPin> {
  const known = opts.qualifiedEvermindHead !== undefined && opts.qualifiedEvermindHead === runModel;
  return known ? evermindCodingPinOf(runModel, { model: runModel, qualified: true }) : resolveEvermindCodingPin(env, db, tenantId, runModel);
}
