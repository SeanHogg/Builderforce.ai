/**
 * The embedded runner's sampling inputs (pipeline-bench D4): the operator's temperature outranks the persona, the persona applies
 * to chat turns only, and the run's inputs reach the loop through `applyExtraParamsToAgent` → `Agent.sampling`.
 */
import { describe, expect, it } from "vitest";
import { samplingFor, type SamplingOverride } from "@builderforce/agent-run";
import type { StreamFn } from "../../builderforce/agent-loop/index.js";
import type { Api, Context, Model, SimpleStreamOptions } from "../../builderforce/model/types.js";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import { applyExtraParamsToAgent } from "./extra-params.js";
import { chatTemperatureOf, runnerSampling } from "./run-sampling.js";

const configured = (temperature: number) =>
  ({ agents: { defaults: { models: { "p/m": { params: { temperature } } } } } }) as unknown as BuilderForceAgentsConfig;
const base = { cfg: undefined, provider: "p", modelId: "m" };

describe("runnerSampling", () => {
  it("is undefined when nothing is set, so the role table decides", () => {
    expect(runnerSampling(base)).toBeUndefined();
    expect(chatTemperatureOf(undefined)).toBe(0.3);
  });

  it("reads the explicit request first, else the model's configured temperature", () => {
    expect(runnerSampling({ ...base, cfg: configured(0.4) })).toEqual({ temperature: 0.4 });
    expect(runnerSampling({ ...base, cfg: configured(0.4), requestedTemperature: 0.6 })).toEqual({ temperature: 0.6 });
  });

  it("drops a value that is not a finite number", () => {
    expect(runnerSampling({ ...base, requestedTemperature: Number.NaN, personaTemperature: Number.POSITIVE_INFINITY })).toBeUndefined();
  });

  it("regression: configured 0.1 + persona 0.9 → a chat turn sends 0.1", () => {
    const sampling = runnerSampling({ ...base, cfg: configured(0.1), personaTemperature: 0.9 });
    expect(chatTemperatureOf(sampling)).toBe(0.1);
    expect(samplingFor("code", sampling)).toEqual({ temperature: 0.1 });
  });

  it("regression: a persona alone sets the chat turn only; every other role keeps the table", () => {
    const sampling = runnerSampling({ ...base, personaTemperature: 0.9 });
    expect(chatTemperatureOf(sampling)).toBe(0.9);
    expect(samplingFor("plan", sampling)).toEqual({ temperature: 0 });
  });
});

describe("applyExtraParamsToAgent: the run's sampling", () => {
  /** The temperature the wrapped stream hands the base stream when the turn itself names none. */
  const sentTemperature = (agent: { streamFn?: StreamFn; lastOptions?: SimpleStreamOptions }): number | undefined => {
    void agent.streamFn?.({ api: "openai-completions", provider: "p", id: "m" } as unknown as Model<Api>, { messages: [] } as unknown as Context, {} as SimpleStreamOptions);
    return agent.lastOptions?.temperature;
  };
  const agentRecording = () => {
    const agent: { streamFn?: StreamFn; lastOptions?: SimpleStreamOptions; sampling?: SamplingOverride } = {};
    agent.streamFn = ((_m, _c, options) => {
      agent.lastOptions = options;
      return {} as ReturnType<StreamFn>;
    }) as StreamFn;
    return agent;
  };

  it("regression: the run's sampling is set on the agent, so the loop's model policy reads it (D4)", () => {
    const agent = agentRecording();
    const sampling = { temperature: 0.1, personaTemperature: 0.9 };
    applyExtraParamsToAgent(agent, undefined, "p", "m", undefined, sampling);
    expect(agent.sampling).toBe(sampling);
  });

  it("a later call with no sampling clears an earlier attempt's", () => {
    const agent = agentRecording();
    applyExtraParamsToAgent(agent, undefined, "p", "m", undefined, { temperature: 0.1 });
    applyExtraParamsToAgent(agent, undefined, "p", "m");
    expect(agent.sampling).toBeUndefined();
  });

  it("keeps the persona's temperature as the stream wrapper's default, below an explicit request", () => {
    const persona = agentRecording();
    applyExtraParamsToAgent(persona, undefined, "p", "m", undefined, { personaTemperature: 0.9 });
    expect(sentTemperature(persona)).toBe(0.9);
    const explicit = agentRecording();
    applyExtraParamsToAgent(explicit, undefined, "p", "m", { temperature: 0.2 }, { temperature: 0.2, personaTemperature: 0.9 });
    expect(sentTemperature(explicit)).toBe(0.2);
  });
});
