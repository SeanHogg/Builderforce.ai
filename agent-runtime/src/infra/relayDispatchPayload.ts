/**
 * The run payload a relay dispatch carries (the same JSON string the cloud surfaces read), reduced to what the on-prem engine
 * takes from it: the model, whether the SERVER decided that model is a hard pin (`modelStrict`, stamped on every host delivery
 * by the one strict-pin decision — the API's `decideStrictPin`, through `strictPinnedPayload` — never inferred here), the
 * operator's sampling the server stamped beside it (`sampling`, a tenant model's stored params), the tenant model's directives
 * the server stamped when it removed the model's ref (`directives`, put ahead of the run's system prompt), and the compiled
 * governance gates.
 */
import { samplingOfFields, type ModelSampling } from "@builderforce/agent-run";
import { coercePolicyGates, type PolicyGate } from "@builderforce/agent-tools";
import { logWarn } from "../logger.js";

export interface RelayDispatchPayload {
  model?: string;
  /** The server's decision: `model` is the caller's honoured explicit pin. Never true without a model. */
  modelStrict?: true;
  /** The server's operator sampling (it outranks the role table on every turn, D4); absent ⇒ the table decides. */
  sampling?: ModelSampling;
  /** The server's tenant-model directives, ahead of the run's system prompt; only a non-empty string. */
  directives?: string;
  policyGates: PolicyGate[];
}

/** Read the dispatch's payload string. A payload that is not JSON is reported and read as empty (engine default model, no gates). */
export function readRelayDispatchPayload(raw: unknown): RelayDispatchPayload {
  if (typeof raw !== "string") return { policyGates: [] };
  let parsed: { model?: unknown; modelStrict?: unknown; sampling?: unknown; directives?: unknown; policyGates?: unknown } | null;
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch (err) {
    logWarn(`[builderforce] dispatch payload is not JSON; running on the engine default model with no gates: ${err instanceof Error ? err.message : String(err)}`);
    return { policyGates: [] };
  }
  if (!parsed || typeof parsed !== "object") return { policyGates: [] };
  const model = typeof parsed.model === "string" && parsed.model.trim() ? parsed.model.trim() : undefined;
  // The stamped `sampling`, carrying only its finite numbers (agent-run's one filter); nothing when none is.
  const { sampling } = parsed.sampling && typeof parsed.sampling === "object" ? samplingOfFields(parsed.sampling as { temperature?: unknown; topP?: unknown }) : {};
  return {
    ...(model ? { model } : {}),
    ...(model && parsed.modelStrict === true ? { modelStrict: true as const } : {}),
    ...(sampling ? { sampling } : {}),
    ...(typeof parsed.directives === "string" && parsed.directives.trim() ? { directives: parsed.directives } : {}),
    // Governance gates ride the same payload string the cloud surfaces read, so a self-hosted run enforces the SAME compiled policy.
    policyGates: coercePolicyGates(parsed.policyGates),
  };
}
