/** The platform memory is qualified by the PLATFORM project/session the host passes, never by the application id (WC-G021). */
import { describe, expect, it, vi } from "vitest";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { PLATFORM_MEMORY_UNSCOPED, startBrowserWorkforce, type AiForwarder, type BrowserWorkforceHost } from "./browser.js";
import type { AgentMemoryClient } from "./connectedMemory.js";

const MANIFEST = {
  name: "blog",
  resources: { brain: { type: "ai", models: ["acme/model"] } },
  agents: { writer: { role: "writer", tools: [], memory: "writer-notes" } },
  capabilities: { workforce: { objectives: { posts: { description: "Write posts" } } } },
};
const relay: AiForwarder = { async *forwardAi() { yield new TextEncoder().encode("{}"); } };
const client = (): AgentMemoryClient => ({ recall: vi.fn(async () => []), remember: vi.fn(async () => ({ id: "k" })), forget: vi.fn(async () => true) });

function host(overrides: Partial<BrowserWorkforceHost>): BrowserWorkforceHost {
  return { manifest: MANIFEST, relay, environment: "preview", applicationId: "app-container-tmp-123", environmentPort: () => ({}) as EnvironmentToolPort, readText: () => undefined, durable: false, report: vi.fn(), ...overrides };
}

describe("startBrowserWorkforce platform memory scope", () => {
  it("regression: the memory is qualified by the host's memoryScope, not by the application id", async () => {
    const memory = client();
    const started = await startBrowserWorkforce(host({ memory, memoryScope: "42" }));
    if (!started.ok) throw new Error("did not start");
    await started.workforce.memory.recall("writer", "tone");
    expect(memory.recall).toHaveBeenCalledWith({ scope: "42", agentId: "writer" }, "tone", undefined);
  });

  it("regression: with no platform scope (an unlinked project) the host store serves and the person is told", async () => {
    const memory = client();
    const report = vi.fn();
    const started = await startBrowserWorkforce(host({ memory, report }));
    if (!started.ok) throw new Error("did not start");
    await started.workforce.memory.recall("writer", "tone");
    expect(memory.recall).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith("diagnostics", "agents", PLATFORM_MEMORY_UNSCOPED);
  });
});
