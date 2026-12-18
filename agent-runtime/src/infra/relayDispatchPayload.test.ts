/** The relay forwards the SERVER's strict-pin decision (pipeline-bench D4, B1); it never infers strictness from a model id. */
import { describe, expect, it } from "vitest";
import { readRelayDispatchPayload } from "./relayDispatchPayload.js";

describe("readRelayDispatchPayload", () => {
  it("regression: a dispatch carrying a model alone is NOT strict on-prem (a default/base-model or Evermind seed)", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ model: "base/agent-model" }))).toEqual({ model: "base/agent-model", policyGates: [] });
  });

  it("regression: the server's modelStrict on an explicit pin passes through to the engine dispatch", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ model: " vendor/pinned ", modelStrict: true })))
      .toEqual({ model: "vendor/pinned", modelStrict: true, policyGates: [] });
  });

  it("drops modelStrict with no model, and a modelStrict that is not exactly true", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ modelStrict: true }))).toEqual({ policyGates: [] });
    expect(readRelayDispatchPayload(JSON.stringify({ model: "m", modelStrict: "yes" }))).toEqual({ model: "m", policyGates: [] });
  });

  it("regression: the server's operator sampling passes through to the engine dispatch (B1)", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ model: "m", sampling: { temperature: 0.7, topP: 0.9 } })))
      .toEqual({ model: "m", sampling: { temperature: 0.7, topP: 0.9 }, policyGates: [] });
    // A topP-only operator: no temperature appears.
    expect(readRelayDispatchPayload(JSON.stringify({ sampling: { topP: 0.8 } }))).toEqual({ sampling: { topP: 0.8 }, policyGates: [] });
  });

  it("drops a sampling with no finite number in it", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ sampling: { temperature: "hot" } }))).toEqual({ policyGates: [] });
    expect(readRelayDispatchPayload(JSON.stringify({ sampling: 0.5 }))).toEqual({ policyGates: [] });
  });

  it("regression: the server's tenant-model directives pass through to the engine dispatch (DEFER-G033)", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ directives: "Answer in French.", sampling: { topP: 0.9 } })))
      .toEqual({ sampling: { topP: 0.9 }, directives: "Answer in French.", policyGates: [] });
  });

  it("drops directives that are not a non-empty string", () => {
    expect(readRelayDispatchPayload(JSON.stringify({ directives: "  " }))).toEqual({ policyGates: [] });
    expect(readRelayDispatchPayload(JSON.stringify({ directives: ["Answer in French."] }))).toEqual({ policyGates: [] });
  });

  it("reads a missing or non-JSON payload as empty", () => {
    expect(readRelayDispatchPayload(undefined)).toEqual({ policyGates: [] });
    expect(readRelayDispatchPayload("not json")).toEqual({ policyGates: [] });
  });
});
