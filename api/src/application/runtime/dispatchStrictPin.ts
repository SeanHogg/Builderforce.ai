/**
 * dispatchStrictPin — the SERVER's decision for a run delivered to an on-prem host, stamped on the payload (pipeline-bench D4):
 * whether its model is a hard pin (`modelStrict: true`, B1) and the operator's sampling (`sampling: { temperature?, topP? }`,
 * a tenant model's stored params). The host only forwards both; it never infers strictness and never reads sampling elsewhere.
 *
 * Every host delivery goes through {@link strictPinnedPayload}: the pinned-host dispatch (`startDispatchedExecution`), the
 * broadcast to every connected host (`taskBroadcast`) and the failover re-delivery (`hostFailoverRedispatch`). It decides with
 * THE strict-pin decision the cloud run's pick makes (`llm/decideStrictPin`), over inputs resolved by the same seam
 * (`strictPinInputs`): a `tenant_model:` ref expanded to its base model and its stored sampling, the Evermind coding gate's
 * answer, and the tenant's plan, entitlement and connected accounts.
 *
 * Both fields are the server's alone: any `modelStrict` or `sampling` already on the payload (a caller's stamp, or a stored one a
 * failover re-delivers) is dropped and re-decided, on every path — no model, not strict, and a lookup that failed. An
 * `evermind/` model it does not pin is dropped from the payload, as the cloud run drops it (see {@link strictPinnedPayload}). Any
 * other model it does not pin stays on the payload as the host's soft seed, which differs on purpose from the cloud's `softSeed`
 * (which ignores an unhonoured pick): the gateway's entitlement gate still governs that model on every call the host makes.
 *
 * Known divergence, kept by decision: a `tenant_model:` ref whose base is an unqualified Evermind head is not dropped here (the
 * ref is not an `evermind/` model), so the gateway expands it and hard-pins the head, while the cloud soft-seeds its coding pool
 * under the tenant model's directives.
 *
 * A lookup that fails is reported, and the payload goes out as though nothing were decided: no `modelStrict`, no `sampling`, and
 * an `evermind/` model dropped, since it cannot be shown to be pinned.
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
import { resolveStrictPinInputs } from './strictPinInputs';

/** What the server decided for one host delivery. */
export interface DispatchDecision {
  /** The payload's model is a hard pin. */
  strict: boolean;
  /** The operator's sampling (a tenant model's stored params); absent ⇒ the host's role table decides. */
  sampling?: ModelSampling;
  /** Remove the payload's model: an `evermind/` model the decision does not pin (the host routes its own default). */
  dropModel?: boolean;
}

/**
 * The payload carrying exactly the server's decision: any incoming `modelStrict` and `sampling` are removed, then
 * `modelStrict: true` and the decided `sampling` are added back when decided. A payload with nothing to remove and nothing to
 * add is returned untouched.
 */
export function withDispatchDecision(payload: string | undefined, decision: DispatchDecision): string | undefined {
  const obj = payloadObject(payload);
  const changes = decision.strict || decision.sampling !== undefined || decision.dropModel === true;
  if (!changes && !('modelStrict' in obj) && !('sampling' in obj)) return payload;
  const { modelStrict: _strict, sampling: _sampling, ...rest } = obj;
  const { model: _model, ...withoutModel } = rest;
  return JSON.stringify({
    ...(decision.dropModel ? withoutModel : rest),
    ...(decision.strict ? { modelStrict: true } : {}),
    ...(decision.sampling ? { sampling: decision.sampling } : {}),
  });
}

/**
 * The payload, stamped with the server's decision. The payload's model is left as the caller sent it (a `tenant_model:` ref still
 * carries its directives to the gateway); only the decision reads the expanded model.
 *
 * An `evermind/` model the decision does not pin is REMOVED, as the cloud run drops it: there an Evermind head that is not
 * pinned never runs, not even as a soft seed (`honouredStrictPin` reads an unqualified head as no pick, and the soft seed
 * ignores the pick), so the run takes the plan's coding default. The gateway hard-pins every `evermind/` model it receives (a
 * tenant's Evermind never cascades or bills out to an external vendor), so the drop has to happen here. Any other unpinned
 * model stays on the payload as the host's soft seed.
 *
 * A payload with no model costs no lookup. `qualifiedEvermindHead` is a project head the caller already passed through the
 * coding gate, so the gate is not asked again for it (see `resolveStrictPinInputs`).
 */
export async function strictPinnedPayload(
  env: Env, db: Db, tenantId: number, payload: string | undefined, opts: { qualifiedEvermindHead?: string } = {},
): Promise<string | undefined> {
  const model = parseModel(payload);
  if (!model) return withDispatchDecision(payload, { strict: false });
  const evermind = isEvermindModelId(model);
  try {
    const resolved = await resolveStrictPinInputs(env, db, tenantId, model, opts);
    const strict = resolved.model !== undefined && resolved.inputs !== undefined
      && decideStrictPin(resolved.model, resolved.inputs) !== undefined;
    return withDispatchDecision(payload, {
      strict,
      ...(resolved.sampling ? { sampling: resolved.sampling } : {}),
      ...(!strict && evermind ? { dropModel: true } : {}),
    });
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/runtime/dispatchStrictPin.ts',
      operation: 'strictPinnedPayload',
      context: { logMessage: '[runtime-dispatch] strict-pin decision failed; the pin stays soft', details: { tenantId, error } },
    });
    return withDispatchDecision(payload, { strict: false, ...(evermind ? { dropModel: true } : {}) });
  }
}
