/**
 * regression: a store that cannot save the state at settle is REPORTED on the run's trace (`run.store_save_failed`), never
 * swallowed; the run still returns its state to the caller.
 */
import { expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { runAgent, type RunEvent, type RunPorts } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

it("regression: a failed store save emits run.store_save_failed with the reason and the outcome kind", async () => {
  const events: RunEvent[] = [];
  const ports: RunPorts = {
    model: { complete: async () => ({ content: "All done." }) },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => { throw new Error("disk full"); } },
    events: { emit: (event) => { events.push(event); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
  const outcome = await runAgent({ task: TEST_TASK, policy: TEST_POLICY, ports });
  expect(outcome.state).toBeDefined();
  const failed = events.filter((e) => e.kind === "run.store_save_failed");
  expect(failed).toEqual([{ kind: "run.store_save_failed", step: outcome.state.step, outcome: outcome.kind, reason: "disk full" }]);
});
