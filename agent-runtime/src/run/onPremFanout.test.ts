import { expect, it, vi } from "vitest";
import { childProvider } from "@builderforce/agent-run";
import { spawnAgentsTool } from "@builderforce/agent-tools";
import { buildOnPremProvider } from "./onPremProvider.js";

vi.mock("./nodeMemory.js", () => ({ buildNodeMemory: async () => undefined }));
vi.mock("../agents/node-capability-provider.js", () => ({ catalogNodeCapabilityProvider: async () => ({ capabilities: new Set(["repo.read"]) }) }));

const workstreams = ["a", "b"].map(label => ({ label, task: "Review " + label, role: "explore" }));

it("regression: the shared batch tool waits for each on-prem child and returns reports in order", async () => {
  const events: string[] = [];
  const caps = await buildOnPremProvider({ workspaceRoot: process.cwd(), async spawn({ label }) {
    events.push("start " + label);
    await Promise.resolve();
    events.push("end " + label);
    return { ok: true, output: label };
  } });
  expect(caps.capabilities.has("orchestrate.fanout")).toBe(true);
  expect(caps.capabilities.has("orchestrate.live")).toBe(false);
  expect(childProvider(caps).capabilities.has("orchestrate.fanout")).toBe(false);
  const result = await spawnAgentsTool.execute({ workstreams }, { caps });
  expect(events).toEqual(["start a", "end a", "start b", "end b"]);
  expect(result.data).toMatchObject({ ok: true, workstreams: [{ output: "a" }, { output: "b" }] });
  expect(result.data.next).not.toContain("wait_agents");
});

it("regression: cancellation skips queued children and a host without spawn gets no batch capability", async () => {
  const root = { workspaceRoot: process.cwd() };
  expect((await buildOnPremProvider(root)).capabilities.has("orchestrate.fanout")).toBe(false);
  const controller = new AbortController();
  const spawn = vi.fn(async () => { controller.abort(); return { ok: true }; });
  const caps = await buildOnPremProvider({ ...root, spawn });
  await expect(spawnAgentsTool.execute({ workstreams }, { caps, signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(spawn).toHaveBeenCalledTimes(1);
});
