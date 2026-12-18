/**
 * The embedded runner's sampling inputs for the ONE role table (pipeline-bench D4, `samplingFor`), as the cloud reads them:
 *  - the operator's temperature — an explicit request (`streamParams.temperature`), else the model's configured params — outranks
 *    the table on every turn, and outranks the persona;
 *  - the persona's temperature (its psychometric profile) applies to the `chat` role only;
 *  - a topP-only operator sends no temperature (`samplingFor`). The runner's operator inputs carry no topP today (the channel stream
 *    sends none), so that rule never fires here; it is the table's, not this module's.
 * Pure.
 */
import { samplingFor, samplingPolicy, type SamplingOverride } from "@builderforce/agent-run";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import { resolveExtraParams } from "./extra-params.js";

export interface RunnerSamplingInput {
  cfg: BuilderForceAgentsConfig | undefined;
  provider: string;
  modelId: string;
  /** The caller's explicit temperature for this run. */
  requestedTemperature?: number;
  /** The active persona's temperature. */
  personaTemperature?: number;
}

/** The run's sampling inputs (`AgentLoopConfig.sampling`); undefined when none is set, so the table decides. */
export function runnerSampling(input: RunnerSamplingInput): SamplingOverride | undefined {
  const configured = resolveExtraParams({ cfg: input.cfg, provider: input.provider, modelId: input.modelId })?.temperature;
  return samplingPolicy({
    temperature: input.requestedTemperature ?? (typeof configured === "number" ? configured : undefined),
    personaTemperature: input.personaTemperature,
  }).sampling;
}

/** The temperature a chat turn of this run actually sends (what the personality telemetry reports); undefined for nucleus-only. */
export function chatTemperatureOf(sampling: SamplingOverride | undefined): number | undefined {
  return samplingFor("chat", sampling).temperature;
}
