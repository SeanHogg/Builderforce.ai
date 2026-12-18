/**
 * policy/model/sampling — THE sampling table (pipeline-bench D4): how a turn samples, per role, decided once here and carried on
 * every request (`ModelRequest.sampling`). Before it, sampling was scattered: the Brain's stream hard-coded 0.3 for every turn,
 * on-prem sent its runner's configured temperature, the cloud a tenant model's or persona's, and the gateway transport none, so
 * the same prompt sampled differently on every surface.
 *
 * A transport sends what the decision says and decides nothing (it spells it with {@link samplingFields} or
 * {@link openAiSamplingFields}). The one exemption is a local runtime whose provider picks sampling per model
 * (`BrainTransport.providerSampling`): it is sent no sampling at all.
 *
 * The run's own inputs (`RunPolicy.sampling`, read by {@link samplingFor} — the ONE rule):
 *  - an OPERATOR's sampling (a tenant model's stored params, a Run-now override, a runner's configured temperature) outranks the
 *    table on every role of the run's turns;
 *  - a PERSONA's temperature (`personaTemperature`, compiled from the agent's psychometric profile) is how the agent TALKS, so it
 *    applies to the `chat` role only: planning, review, verification, coding, exploring and summaries keep the table;
 *  - an operator who set `topP` and no temperature asked for nucleus sampling alone: no temperature is sent at all — neither the
 *    table's nor the persona's. The operator's intent wins, and a provider that refuses both fields together is never sent both.
 * A summary is never one of the run's turns, so it keeps the table's `utility` row.
 *
 * No `node:*` imports, no DOM.
 */

import { isModelRole, type ModelRole } from "@builderforce/agent-tools";
import type { ModelSampling } from "../../contractModel.js";

/** The run's sampling inputs (`RunPolicy.sampling`). */
export interface SamplingOverride {
  /** The operator's temperature: outranks the table on every role. */
  temperature?: number;
  /** The operator's nucleus sampling: outranks the table; with no `temperature`, no temperature is sent (not even the persona's). */
  topP?: number;
  /** The persona's temperature: the `chat` role only, below an operator's `temperature`. */
  personaTemperature?: number;
}

/** The role a request that names none (or names one that is not a model role) samples as: a conversation. */
export const DEFAULT_SAMPLING_ROLE: ModelRole = "chat";

/** One row per model role: how its turns sample. */
export const ROLE_SAMPLING: Readonly<Record<ModelRole, { temperature: number; topP?: number }>> = {
  // Analysis must be reproducible: the same ask plans the same way.
  plan: { temperature: 0 },
  // A verdict must not flip between two asks of the same change.
  review: { temperature: 0 },
  // Mechanical checks have one right answer.
  verify: { temperature: 0 },
  // A little room to find an edit that applies, still close to deterministic.
  code: { temperature: 0.2 },
  // Breadth in where to look, without drifting off the question (sampled as a coder reads).
  explore: { temperature: 0.2 },
  // Summaries and folds: faithful to the source, with room to compress (the former summary constant).
  utility: { temperature: 0.2 },
  // Conversation reads naturally (the Brain's former default for every turn).
  chat: { temperature: 0.3 },
};

/** THE rule: how a turn of `role` samples — the table's row under the run's inputs (see the header). */
export function samplingFor(role: string | undefined, override?: SamplingOverride): ModelSampling {
  const key = isModelRole(role) ? role : DEFAULT_SAMPLING_ROLE;
  const row = ROLE_SAMPLING[key];
  const topP = override?.topP ?? row.topP;
  const operatorTopPOnly = override?.topP !== undefined && override.temperature === undefined;
  // An operator's topP with no operator temperature: nucleus sampling alone — neither the persona's nor the table's temperature.
  const temperature = operatorTopPOnly
    ? undefined
    : override?.temperature ?? (key === "chat" ? override?.personaTemperature : undefined) ?? row.temperature;
  return { ...(temperature !== undefined ? { temperature } : {}), ...(topP !== undefined ? { topP } : {}) };
}

/** THE sampling-value filter: a sampling field counts only when it is a finite number (NaN and ±Infinity never reach a wire). */
export const isFiniteSamplingValue = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const finite = isFiniteSamplingValue;

/**
 * The run's sampling inputs, as the policy field a surface spreads into its `RunPolicy` (`{ sampling }`): only the fields that
 * are finite numbers, and no field at all when none is, so the table decides.
 */
export function samplingPolicy(
  params: { temperature?: number | null; topP?: number | null; personaTemperature?: number | null } | undefined,
): { sampling?: SamplingOverride } {
  if (!params || (!finite(params.temperature) && !finite(params.topP) && !finite(params.personaTemperature))) return {};
  return {
    sampling: {
      ...(finite(params.temperature) ? { temperature: params.temperature } : {}),
      ...(finite(params.topP) ? { topP: params.topP } : {}),
      ...(finite(params.personaTemperature) ? { personaTemperature: params.personaTemperature } : {}),
    },
  };
}

/** A decided sampling in the camelCase names the wire client and the Brain stream take; empty when none was decided. */
export function samplingFields(sampling: ModelSampling | undefined): { temperature?: number; topP?: number } {
  return {
    ...(sampling?.temperature !== undefined ? { temperature: sampling.temperature } : {}),
    ...(sampling?.topP !== undefined ? { topP: sampling.topP } : {}),
  };
}

/** A decided sampling in the OpenAI wire's body names (`temperature`, `top_p`); empty when none was decided. */
export function openAiSamplingFields(sampling: ModelSampling | undefined): { temperature?: number; top_p?: number } {
  return {
    ...(sampling?.temperature !== undefined ? { temperature: sampling.temperature } : {}),
    ...(sampling?.topP !== undefined ? { top_p: sampling.topP } : {}),
  };
}

/**
 * The inverse of {@link samplingFields}: camelCase `temperature`/`topP` fields (a Brain stream's options) read back as the request
 * field (`{ sampling }`), carrying only the finite numbers present ({@link isFiniteSamplingValue}), and no field at all when
 * neither is.
 */
export function samplingOfFields(fields: { temperature?: unknown; topP?: unknown }): { sampling?: ModelSampling } {
  const temperature = finite(fields.temperature) ? fields.temperature : undefined;
  const topP = finite(fields.topP) ? fields.topP : undefined;
  if (temperature === undefined && topP === undefined) return {};
  return { sampling: { ...(temperature !== undefined ? { temperature } : {}), ...(topP !== undefined ? { topP } : {}) } };
}

/** The inverse of {@link openAiSamplingFields}: an OpenAI body's `temperature`/`top_p` read back as `{ sampling }` (see {@link samplingOfFields}). */
export function samplingOfOpenAiFields(body: { temperature?: unknown; top_p?: unknown }): { sampling?: ModelSampling } {
  return samplingOfFields({ temperature: body.temperature, topP: body.top_p });
}
