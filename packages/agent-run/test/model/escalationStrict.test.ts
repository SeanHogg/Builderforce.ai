/**
 * An escalated or strict-failover turn ASKS strictly, with the run's operator sampling — proven through the run's own turn path
 * (`runAgent` → `modelHook.resolve` / `turnFields` → the request the transport receives), not a hand-built request (pipeline-bench
 * D4, S4). The model policy's state is moved by the code that moves it in a run: the cascade's `escalate` and the run-policy
 * reducer's strict failover; the run then resumes from that state, and its first request is what the transport is asked.
 */
import { describe, expect, it } from "vitest";
import { reduceRunPolicy } from "@builderforce/run-policy";
import type { ModelRequest, RunPolicy, RunPorts, RunState } from "../../src/contract.js";
import { CascadeSession } from "../../src/policy/guards/cascade.js";
import { runAgent } from "../../src/runAgent.js";
import { freshState } from "../../src/runState.js";
import { openingRows } from "../../src/turnContext.js";
import { TEST_POLICY } from "../support/policyContext.js";

const TASK = { prompt: "Do the work.", dispatch: { source: "chat" as const } };
const SAMPLING = { temperature: 0.6, topP: 0.9 };

function recording(): { ports: RunPorts; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  const ports: RunPorts = {
    model: {
      complete: async (request) => {
        asked.push(JSON.parse(JSON.stringify(request)) as ModelRequest);
        return { content: "done", ...(request.model ? { model: request.model } : {}) };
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

async function firstAsk(policy: RunPolicy, model: RunState["model"]): Promise<ModelRequest> {
  const run = recording();
  const resume: RunState = { ...freshState(policy), messages: openingRows(TASK), model };
  await runAgent({ task: TASK, policy, ports: run.ports, resume, maxSteps: 1 });
  expect(run.asked.length).toBeGreaterThan(0);
  return run.asked[0]!;
}

describe("an escalated turn, through the run", () => {
  it("regression: the cascade's escalation target is asked strictly, with the operator's sampling", async () => {
    const policy: RunPolicy = { ...TEST_POLICY, modelStart: { model: "weak", strict: false }, sampling: SAMPLING };
    const ladder = { candidates: ["weak", "mid"], rankOf: (m: string) => (m === "weak" ? 0 : 1) };
    const features = { actionType: "bugfix", role: "code", promptTokens: 10, toolCount: 3, turnIndex: 0 };
    const cascade = new CascadeSession(false, undefined);
    const seeded = await cascade.seed(freshState(policy).model, { strict: false, ladder, features });
    const escalated = cascade.escalate(seeded, ladder, "weak");
    expect(escalated?.model).toBe("mid");

    const asked = await firstAsk(policy, escalated!);
    expect(asked).toMatchObject({ model: "mid", strict: true, sampling: SAMPLING });
  });

  it("an unescalated soft seed is asked softly, with the same sampling", async () => {
    const policy: RunPolicy = { ...TEST_POLICY, modelStart: { model: "weak", strict: false }, sampling: SAMPLING };
    const asked = await firstAsk(policy, freshState(policy).model);
    expect(asked.model).toBe("weak");
    expect(asked.strict ?? false).toBe(false);
    expect(asked.sampling).toEqual(SAMPLING);
  });
});

describe("a strict-failover turn, through the run", () => {
  it("regression: the failover target is asked strictly, with the operator's sampling", async () => {
    const policy: RunPolicy = { ...TEST_POLICY, pinnedModel: "seed/m", modelOptions: { strictFailover: true }, sampling: SAMPLING };
    const failedOver = reduceRunPolicy(freshState(policy).model, { type: "stalled", resolvedModel: "seed/m", pick: () => "other/m" });

    const asked = await firstAsk(policy, failedOver);
    expect(asked).toMatchObject({ model: "other/m", strict: true, sampling: SAMPLING });
  });
});
