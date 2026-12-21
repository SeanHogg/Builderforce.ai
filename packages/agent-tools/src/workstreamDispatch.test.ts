import { expect, it, vi } from "vitest";
import { executeSpawnAgent, executeWorkstreams, spawnAgentsTool } from "./subagent-tools.js";

const streams = ["first", "second"].map(label => ({ label, task: "Explain " + label, role: "explore" }));

it("regression: no child starts until every identity has passed validation", async () => {
  const start = vi.fn(() => ({ ok: true }));
  const result = await executeWorkstreams(streams, { live: true,
    prepare: async stream => stream.label === "second" ? "unavailable" : start });
  expect(result.data).toEqual({ ok: false, error: "workstream 'second': unavailable" });
  expect(start).not.toHaveBeenCalled();
});

it("regression: registry and editor share command-only refusal before starting any workstream", async () => {
  const spawn = vi.fn(async () => ({ ok: true }));
  const result = await spawnAgentsTool.execute({ workstreams: [...streams, { role: "verify", task: "pnpm test" }] },
    { caps: { capabilities: new Set(["orchestrate", "orchestrate.fanout"]), orchestration: { spawn } } });
  expect(result.data.ok).toBe(false);
  expect(spawn).not.toHaveBeenCalled();
});

it("regression: single-child hosts receive the same normalized input and refuse commands without spawning", async () => {
  const start = vi.fn(async () => ({ ok: true }));
  expect((await executeSpawnAgent({ task: "pnpm test", role: "verify" }, start)).ok).toBe(false);
  expect(start).not.toHaveBeenCalled();
  await executeSpawnAgent({ task: " Explain a ", role: " Explore ", context: " read b ", as_agent: " Ada " }, start);
  expect(start).toHaveBeenCalledWith({ task: "Explain a", label: "Explain a", role: "explore", context: "read b", asAgent: "Ada" });
});
