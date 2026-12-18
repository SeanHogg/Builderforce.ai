/**
 * The route-around re-ask's sampling (pipeline-bench D4): a turn re-asked on the cascade after a transport failure samples as
 * its role does, with the run's operator override (`RunPolicy.sampling`) still outranking the table — never dropped on the retry.
 */
import { describe, expect, it } from "vitest";
import type { ModelCompletion, ModelRequest, RunPolicy, RunPorts } from "../../src/contract.js";
import { ModelTransportError } from "../../src/contract.js";
import { samplingFor } from "../../src/policy/model/sampling.js";
import { runAgent } from "../../src/runAgent.js";
import { TEST_POLICY } from "../support/policyContext.js";

const TASK = { prompt: "Do the work.", dispatch: { source: "chat" as const } };

/** The first ask fails with a 429 (a strict pin the policy releases); the re-ask answers. */
function failingOnce() {
  const asked: ModelRequest[] = [];
  let i = 0;
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        asked.push(request);
        if (i++ === 0) throw new ModelTransportError("the gateway answered 429", 429);
        const done: ModelCompletion = { content: "done", model: "sonnet" };
        return done;
      },
    },
    capabilities: { capabilities: new Set() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  };
  return { ports, asked };
}

const pinned = (extra: Partial<RunPolicy>): RunPolicy => ({ ...TEST_POLICY, modelStart: { model: "opus", strict: true }, ...extra });

describe("routeAround re-ask sampling", () => {
  it("regression: the route-around re-ask carries the run's operator sampling override", async () => {
    const run = failingOnce();
    await runAgent({ task: TASK, policy: pinned({ sampling: { temperature: 0.9, topP: 0.5 } }), ports: run.ports, maxSteps: 1 });
    expect(run.asked.length).toBeGreaterThanOrEqual(2);
    expect(run.asked[0]!.sampling).toEqual({ temperature: 0.9, topP: 0.5 });
    expect(run.asked[1]!.sampling).toEqual({ temperature: 0.9, topP: 0.5 });
  });

  it("with no override the re-ask samples from the role table for its role", async () => {
    const run = failingOnce();
    await runAgent({ task: TASK, policy: pinned({}), ports: run.ports, maxSteps: 1 });
    expect(run.asked[1]!.sampling).toEqual(samplingFor(run.asked[1]!.role));
  });
});
