/**
 * The on-prem policy DATA (pipeline-bench D4): the ONE code-change set, an explicit dispatch pin asked strictly, and a runner's
 * configured temperature carried as the run's sampling override instead of being sent by the model port on its own.
 */
import { describe, expect, it } from "vitest";
import { CODE_CHANGE_TOOLS, samplingFor } from "@builderforce/agent-run";
import { onPremPolicy } from "./onPremRunPorts.js";
import { policyOf as channelPolicyOf } from "./channelRunPorts.js";
import type { AgentLoopConfig } from "../builderforce/agent-loop/agent-loop-config.js";

const BASE = { toolScope: "ticket" as const, request: "fix the bug" };

describe("onPremPolicy", () => {
  it("regression: an on-prem run names the ONE code-change set, so a planner's first edit moves it to code", () => {
    expect(onPremPolicy(BASE).codeChangeTools).toBe(CODE_CHANGE_TOOLS);
  });

  it("regression: an explicit dispatch pin is asked strictly (and stays releasable)", () => {
    expect(onPremPolicy({ ...BASE, pinnedModel: "anthropic/claude", modelStrict: true }).modelOptions).toEqual({ strictPin: true, pinReleasable: true });
  });

  it("regression: the server's operator sampling (a tenant model's stored params) outranks the role table on every role (B1)", () => {
    const { sampling } = onPremPolicy({ ...BASE, pinnedModel: "tenant_model:warm", sampling: { temperature: 0.7, topP: 0.9 } });
    expect(sampling).toEqual({ temperature: 0.7, topP: 0.9 });
    expect(samplingFor("plan", sampling)).toEqual({ temperature: 0.7, topP: 0.9 });
    expect(samplingFor("code", sampling)).toEqual({ temperature: 0.7, topP: 0.9 });
  });

  it("regression: a topP-only operator override sends no temperature on any role (B1)", () => {
    const { sampling } = onPremPolicy({ ...BASE, sampling: { topP: 0.8 } });
    expect(samplingFor("code", sampling)).toEqual({ topP: 0.8 });
    expect(samplingFor("chat", sampling)).toEqual({ topP: 0.8 });
  });

  it("no operator sampling leaves the role table to decide", () => {
    expect(onPremPolicy(BASE).sampling).toBeUndefined();
    expect(onPremPolicy({ ...BASE, sampling: {} }).sampling).toBeUndefined();
  });

  it("a routed seed, or strictness with no model, asks for nothing strict", () => {
    expect(onPremPolicy({ ...BASE, pinnedModel: "anthropic/claude" }).modelOptions).toBeUndefined();
    expect(onPremPolicy({ ...BASE, modelStrict: true }).modelOptions).toBeUndefined();
  });
});

describe("the channel policy's sampling", () => {
  const config = (sampling?: AgentLoopConfig["sampling"]) => ({ model: { provider: "p", id: "m" }, ...(sampling ? { sampling } : {}) }) as unknown as AgentLoopConfig;

  it("regression: a runner's configured temperature is the run's sampling override, not a value the model port sends itself", () => {
    expect(channelPolicyOf(config({ temperature: 0.7 }), "hi").sampling).toEqual({ temperature: 0.7 });
  });

  it("a runner with no configured temperature leaves the role table to decide", () => {
    expect(channelPolicyOf(config(), "hi").sampling).toBeUndefined();
  });

  it("regression: the runner's persona temperature reaches the policy, applied to chat turns only (as on the cloud)", () => {
    const sampling = channelPolicyOf(config({ personaTemperature: 0.9 }), "hi").sampling;
    expect(sampling).toEqual({ personaTemperature: 0.9 });
    expect(samplingFor("chat", sampling)).toEqual({ temperature: 0.9 });
    expect(samplingFor("code", sampling)).toEqual({ temperature: 0.2 });
  });

  it("regression: an operator-configured temperature outranks the persona's on every role", () => {
    const both = config({ temperature: 0.5, personaTemperature: 0.9 });
    const sampling = channelPolicyOf(both, "hi").sampling;
    expect(samplingFor("chat", sampling)).toEqual({ temperature: 0.5 });
    expect(samplingFor("plan", sampling)).toEqual({ temperature: 0.5 });
  });
});
