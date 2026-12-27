import { expect, it } from "vitest";
import { createEnvAgentHost, UnknownAgentRunError } from "./createEnvAgentHost.js";

it("replays outcomes by default and releases a consumed run only after settlement", async () => {
  const host = createEnvAgentHost({
    agents: [{ id: "reader", role: "developer", tools: [] }],
    model: { complete: async () => ({ content: "done" }) },
    environment: () => ({ async call() { throw new Error("unexpected tool"); } }),
    store: () => ({ load: () => undefined, save() {} }),
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  });
  const start = () => host.start("reader", { task: "Summarize", correlation: { environmentId: "e", runtimeId: "r" } });
  const retained = await start();
  const outcome = await host.settled(retained.runId);
  const { runId } = await start();
  const consuming = host.settled(runId, { consume: true });
  const reader = host.settled(runId);
  expect(await consuming).toBe(await reader);
  expect(() => host.events(runId)).toThrow(UnknownAgentRunError);
  expect(() => host.settled(runId)).toThrow(UnknownAgentRunError);
  expect(await host.settled(retained.runId)).toBe(outcome);
});
