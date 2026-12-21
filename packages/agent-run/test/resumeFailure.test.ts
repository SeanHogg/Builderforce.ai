import { expect, it } from "vitest";
import { openRun } from "../src/openRun.js";
import type { RunPorts, RunState } from "../src/index.js";
import { TEST_TASK, TEST_POLICY, schemas } from "./support/policyContext.js";

async function failures(stepped: boolean, successAt = 0) {
  let calls = 0;
  let saved: RunState | undefined;
  const streaks: number[] = [];
  const ports: RunPorts = {
    model: { complete: async request => request.forcedFinish || calls >= 8
      ? { content: request.forcedFinish ? "breaker" : "overrun" }
      : { content: "", toolCalls: [{ id: String(calls), name: "list_files", arguments: JSON.stringify({ path: String(calls) }) }] } },
    platform: { closed: true, schemas: () => schemas(["list_files"]), selection: { query: "", limit: 10, required: new Set() },
      execute: async () => ({ data: "result", isError: ++calls !== successAt }) },
    store: { load: () => saved, save(state) { saved = JSON.parse(JSON.stringify(state)); } },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    human: { ask: async () => ({ kind: "paused" }) },
    events: { emit() {} },
  };
  for (let tick = 0; tick < 10; tick++) {
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports,
      ...(stepped ? { maxSteps: 1 } : {}), ...(saved ? { resume: saved } : {}) });
    if (outcome.kind !== "yielded") return { calls, streaks, outcome: outcome.kind === "finished" ? outcome.output : outcome.kind };
    streaks.push(saved?.failureStreak ?? 0);
  }
  throw new Error("no terminal outcome");
}

it("regression: the tool failure breaker trips on the same call across JSON checkpoints", async () => {
  const continuous = await failures(false);
  expect(continuous).toMatchObject({ calls: 5, outcome: "breaker" });
  expect(await failures(true)).toEqual({ ...continuous, streaks: [1, 2, 3, 4] });
});

it("regression: a successful tool clears the saved streak before the next tick", async () => {
  expect(await failures(true, 3)).toEqual({ calls: 8, streaks: [1, 2, 0, 1, 2, 3, 4], outcome: "breaker" });
});
