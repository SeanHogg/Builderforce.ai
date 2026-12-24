/**
 * regression: a resumable exception belongs to the tick whose turn threw it. One invocation keeps ONE live state across its
 * ticks (`prepareAgent` once, `runTick` per tick), so a cause recorded on tick 1 must not survive into tick 2: tick 2's own
 * NON-resumable failure is a failure, never an eviction to re-arm.
 */
import { expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import type { RunOutcome, RunPorts } from "../../src/index.js";
import { prepareAgent, runTick, type RunAgentInput } from "../../src/runAgent.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

class Evicted extends Error {}

function ports(throws: Error[]): RunPorts {
  return {
    model: { complete: async () => { throw throws.shift() ?? new Error("script exhausted"); } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined, isResumable: (err) => err instanceof Evicted },
    events: { emit: () => undefined },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
}

it("regression: a stale resumable cause from tick 1 does not make a tick-2 non-resumable failure resumable", async () => {
  const evicted = new Evicted("platform eviction");
  const input: RunAgentInput = { task: TEST_TASK, policy: TEST_POLICY, ports: ports([evicted, new Error("model refused the request")]) };
  const prepared = prepareAgent(input);

  const tick1: RunOutcome = await runTick(input, prepared, 1);
  expect(tick1.kind).toBe("failed");
  expect(tick1.kind === "failed" ? tick1.cause : undefined).toBe(evicted);

  // The host re-arms and continues the SAME live state in-process.
  const tick2: RunOutcome = await runTick({ ...input, resume: tick1.state }, prepared, 1);
  expect(tick2.state).toBe(tick1.state);
  expect(tick2.kind).toBe("failed");
  expect(tick2.kind === "failed" ? tick2.cause : "not failed").toBeUndefined();
  expect(tick2.kind === "failed" ? tick2.reason : "").toContain("model refused the request");
});
