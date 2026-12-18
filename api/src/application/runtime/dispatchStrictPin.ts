/**
 * dispatchStrictPin — the SERVER's decision for a run delivered to an on-prem host, stamped on the payload (pipeline-bench D4):
 * whether its model is a hard pin (`modelStrict: true`, B1), the operator's sampling (`sampling: { temperature?, topP? }`, a
 * tenant model's stored params) and, when the tenant model's ref is removed, its directives (`directives`, DEFER-G033). The host
 * only forwards them; it never infers strictness and never reads sampling or directives elsewhere.
 *
 * Every host delivery goes through {@link strictPinnedPayload}: the pinned-host dispatch (`startDispatchedExecution`), the
 * broadcast to every connected host (`taskBroadcast`) and the failover re-delivery (`hostFailoverRedispatch`). It decides with
 * THE strict-pin decision the cloud run's pick makes (`llm/decideStrictPin`), over inputs resolved by the same seam
 * (`strictPinInputs`): a `tenant_model:` ref expanded to its base model, its stored sampling and its directives, the Evermind
 * coding gate's answer, and the tenant's plan, entitlement and connected accounts.
 *
 * All three fields are the server's alone: any `modelStrict`, `sampling` or `directives` already on the payload (a caller's
 * stamp, or a stored one a failover re-delivers) is dropped and re-decided, on every path — no model, not strict, and a lookup
 * that failed.
 *
 * An Evermind model the decision does not pin is dropped from the payload, as the cloud run drops it (see
 * {@link strictPinnedPayload}) — whether the payload named the `evermind/` model itself or a `tenant_model:` ref whose base is
 * one. Dropping a tenant model's ref would lose what the gateway applies when it expands the ref, so its directives are stamped
 * as `directives` (the host puts them ahead of its system prompt, exactly as the cloud run does) and its sampling stays stamped:
 * the same tenant model runs the same model under the same directives and sampling on both surfaces. While the ref is kept, no
 * `directives` is stamped: the gateway applies them itself on expanding it.
 *
 * Any other model the decision does not pin stays on the payload as the host's soft seed, which differs on purpose from the
 * cloud's `softSeed` (which ignores an unhonoured pick): the gateway's entitlement gate still governs that model on every call
 * the host makes.
 *
 * A lookup that fails is reported, and the payload goes out with no `modelStrict`. What else it carries depends on how far the
 * resolution got:
 *  - the run model was resolved (a later lookup — the coding gate, or the tenant inputs after the gate did not pin — failed): the
 *    base model is known. A head the gate pinned never reaches the tenant lookup, so that lookup's failure cannot drop it (S1).
 *    An Evermind base that is not shown to be pinned is dropped exactly as an unpinned one is, its directives and sampling
 *    stamped (a `tenant_model:` ref kept here would be expanded and hard-pinned by the gateway, DEFER-G033). Any other base goes
 *    out as though nothing were decided: no `sampling`, no `directives`, the model kept as the soft seed.
 *  - the run model itself could not be resolved: an `evermind/` model is dropped; a `tenant_model:` ref cannot be expanded, so
 *    it stays for the gateway to expand (dropping it would lose a non-Evermind base model).
 *
 * A dispatch with NO model (none from the caller, the agent or the project's Evermind head) is unchanged on purpose: nothing is
 * pinned, and the host routes its own soft seed exactly as it did before this decision existed.
 */
import type { ModelSampling } from '@builderforce/agent-run';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { decideStrictPin } from '../llm/decideStrictPin';
import { isEvermindModelId } from '../llm/evermindCodingGate';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { parseModel } from './runDispatchPayload';
import { payloadObject } from './runPayloadReaders';
import {
  resolveDispatchEvermindPin, resolveDispatchRunModel, resolveDispatchTenantInputs, type DispatchRunModel,
} from './strictPinInputs';

/** What the server decided for one host delivery. */
export interface DispatchDecision {
  /** The payload's model is a hard pin. */
  strict: boolean;
  /** The operator's sampling (a tenant model's stored params); absent ⇒ the host's role table decides. */
  sampling?: ModelSampling;
  /** Remove the payload's model: an Evermind model the decision does not pin (the host routes its own default). */
  dropModel?: boolean;
  /** A dropped tenant model's directives, for the host to put ahead of its system prompt. */
  directives?: string;
}

/**
 * The payload carrying exactly the server's decision: any incoming `modelStrict`, `sampling` and `directives` are removed, then
 * `modelStrict: true`, the decided `sampling` and the decided `directives` are added back when decided. A payload with nothing to
 * remove and nothing to add is returned untouched.
 */
export function withDispatchDecision(payload: string | undefined, decision: DispatchDecision): string | undefined {
  const obj = payloadObject(payload);
  const changes = decision.strict || decision.sampling !== undefined || decision.dropModel === true || decision.directives !== undefined;
  if (!changes && !('modelStrict' in obj) && !('sampling' in obj) && !('directives' in obj)) return payload;
  const { modelStrict: _strict, sampling: _sampling, directives: _directives, ...rest } = obj;
  const { model: _model, ...withoutModel } = rest;
  return JSON.stringify({
    ...(decision.dropModel ? withoutModel : rest),
    ...(decision.strict ? { modelStrict: true } : {}),
    ...(decision.sampling ? { sampling: decision.sampling } : {}),
    ...(decision.directives ? { directives: decision.directives } : {}),
  });
}

/**
 * The payload, stamped with the server's decision. A model the decision pins, and a non-Evermind model it does not, are left as
 * the caller sent them (a `tenant_model:` ref still carries its directives to the gateway); only the decision reads the expanded
 * model.
 *
 * An Evermind model the decision does not pin — the payload's own `evermind/` model, or the base a `tenant_model:` ref expands to
 * — is REMOVED, as the cloud run drops it: there an Evermind head that is not pinned never runs, not even as a soft seed
 * (`honouredStrictPin` reads an unqualified head as no pick, and the soft seed ignores the pick), so the run takes the plan's
 * coding default under the tenant model's directives and sampling. The gateway hard-pins every `evermind/` model it receives,
 * and every ref it expands to one (a tenant's Evermind never cascades or bills out to an external vendor), so the drop has to
 * happen here, and a dropped ref's directives are stamped in its place.
 *
 * A payload with no model costs no lookup. `qualifiedEvermindHead` is a project head the caller already passed through the
 * coding gate, so the gate is not asked again for it (see `resolveDispatchEvermindPin`).
 */
export async function strictPinnedPayload(
  env: Env, db: Db, tenantId: number, payload: string | undefined, opts: { qualifiedEvermindHead?: string } = {},
): Promise<string | undefined> {
  const model = parseModel(payload);
  if (!model) return withDispatchDecision(payload, { strict: false });
  // Hoisted out of the try: once the run model is resolved, a later lookup's failure still knows the expanded base model.
  let run: DispatchRunModel | undefined;
  try {
    run = await resolveDispatchRunModel(env, db, tenantId, model);
    const strict = run.model !== undefined && await isStrictRunModel(env, db, tenantId, run.model, opts);
    return withDispatchDecision(payload, decisionOver(run, strict));
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/runtime/dispatchStrictPin.ts',
      operation: 'strictPinnedPayload',
      context: { logMessage: '[runtime-dispatch] strict-pin decision failed; the pin stays soft', details: { tenantId, error } },
    });
    // The base model is known: an Evermind base cannot be shown pinned, so it is dropped as an unpinned one is, under its
    // directives and sampling (keeping a `tenant_model:` ref here would let the gateway hard-pin the head, DEFER-G033).
    if (run) return withDispatchDecision(payload, isEvermindModelId(run.model) ? decisionOver(run, false) : { strict: false });
    // The run model itself could not be resolved: only a literal `evermind/` model is known to be one. A `tenant_model:` ref is
    // kept for the gateway to expand, since its base is unknown here and dropping it would lose a non-Evermind base model.
    return withDispatchDecision(payload, { strict: false, ...(isEvermindModelId(model) ? { dropModel: true } : {}) });
  }
}

/**
 * THE decision over a run model. Its first precedence — an Evermind head the coding gate pins — reads no tenant fact, so it is
 * resolved first and the tenant inputs are read only when it does not pin: a pinned head is strict even when the tenant lookup
 * would fail, and costs no tenant read. `decideStrictPin` answers the pinned head itself; skipping the lookup changes no answer.
 */
async function isStrictRunModel(
  env: Env, db: Db, tenantId: number, runModel: string, opts: { qualifiedEvermindHead?: string },
): Promise<boolean> {
  const evermind = await resolveDispatchEvermindPin(env, db, tenantId, runModel, opts);
  if (evermind.pinned !== undefined) return true;
  return decideStrictPin(runModel, { tenant: await resolveDispatchTenantInputs(env, tenantId), evermind }) !== undefined;
}

/** The decision over a resolved run: its sampling, and an Evermind model it does not pin dropped with its directives stamped. */
function decisionOver(run: DispatchRunModel, strict: boolean): DispatchDecision {
  const dropModel = !strict && isEvermindModelId(run.model);
  return {
    strict,
    ...(run.sampling ? { sampling: run.sampling } : {}),
    ...(dropModel ? { dropModel: true, ...(run.directives ? { directives: run.directives } : {}) } : {}),
  };
}
