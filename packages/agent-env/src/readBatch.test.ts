import { afterEach, expect, it, vi } from "vitest";
import { createEnvAgentHost } from "./createEnvAgentHost.js";

afterEach(() => vi.unstubAllEnvs());

it.each(["on", "off"])("regression: shared read batching %s preserves each port call identity", async mode => {
  vi.stubEnv("COST_LEVER_D8_PARALLEL_TOOL_CALLS", mode);
  const calls: string[] = [];
  let active = 0;
  let peak = 0;
  let turns = 0;
  const host = createEnvAgentHost({
    agents: [{ id: "reader", role: "developer", tools: ["env.fs.read"] }],
    model: { complete: async () => turns++ ? { content: "done" } : {
      content: "", toolCalls: ["a", "b"].map(id => ({ id, name: "read_file", arguments: JSON.stringify({ path: id + ".ts" }) })),
    } },
    environment: () => ({ async call(name, args, key) {
      calls.push(name + "/" + key?.toolCallId + "/" + (args as { path: string }).path);
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 10));
      active--;
      return { ok: true, result: { found: true, content: "hello" } };
    } }),
    store: () => ({ load: () => undefined, save() {} }),
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
  });
  const { runId } = await host.start("reader", { task: "Read a.ts and b.ts", correlation: { environmentId: "e", runtimeId: "r" } });
  expect((await host.settled(runId)).kind).toBe("finished");
  expect(calls).toEqual(["env.fs.read/a/a.ts", "env.fs.read/b/b.ts"]);
  expect(peak).toBe(mode === "on" ? 2 : 1);
});
