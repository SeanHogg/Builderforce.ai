/**
 * An agent's own memory on the platform (WC-G021): the connected adapter over an `AgentMemoryClient`, the host store as its
 * fallback, the HTTP client over the shared `FetchJson`, and the workforce that wires them (`memoryClient`).
 */
import { describe, expect, it, vi } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { createAgentMemoryHttpClient, createConnectedAgentMemory, createWorkforceMemory, isAgentMemoryClient, type AgentMemoryClient } from "./connectedMemory.js";
import { createHostAgentMemory, createKnowledgeStore } from "./knowledge.js";
import { readWorkforce, type WorkforceManifest } from "./org.js";
import { createWorkforce } from "./workforce.js";
import { relayAgentMemory } from "./browser.js";

const client = (over: Partial<AgentMemoryClient> = {}): AgentMemoryClient => ({
  recall: vi.fn(async () => [{ id: "k1", title: "Tone", body: "warm" }]),
  remember: vi.fn(async () => ({ id: "Tone" })),
  forget: vi.fn(async () => true),
  ...over,
});

function setup(over: Partial<AgentMemoryClient> | undefined, withClient = true) {
  const store = createKnowledgeStore();
  const fallback = createHostAgentMemory(store, () => "writer-notes");
  const platform = client(over);
  const report = vi.fn();
  const memory = createConnectedAgentMemory({ ...(withClient ? { client: platform } : {}), scope: "app-1", fallback, report });
  return { memory, platform, store, report };
}

describe("createConnectedAgentMemory", () => {
  it("recalls, remembers and forgets through the client, keyed by scope and agent", async () => {
    const { memory, platform } = setup(undefined);
    expect(await memory.recall("writer", "tone", 3)).toEqual([{ id: "k1", title: "Tone", body: "warm" }]);
    expect(platform.recall).toHaveBeenCalledWith({ scope: "app-1", agentId: "writer" }, "tone", 3);
    expect(await memory.remember("writer", { title: "Tone", body: "warm" })).toEqual({ id: "Tone" });
    expect(await memory.forget("writer", "Tone")).toBe(true);
    expect(platform.forget).toHaveBeenCalledWith({ scope: "app-1", agentId: "writer" }, "Tone");
  });

  it("uses the host store, silently, when there is no client (offline)", async () => {
    const { memory, store, report } = setup(undefined, false);
    const { id } = await memory.remember("writer", { title: "Pricing", body: "Buyers compare pricing first." });
    expect(store.get(id)).toMatchObject({ namespace: "writer-notes" });
    expect((await memory.recall("writer", "pricing")).map((entry) => entry.id)).toEqual([id]);
    expect(await memory.forget("writer", id)).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it("reports a failed call and answers from the host store", async () => {
    const { memory, store, report } = setup({ recall: vi.fn(async () => { throw new Error("db down"); }), remember: vi.fn(async () => { throw new Error("401"); }), forget: vi.fn(async () => { throw new Error("gone"); }) });
    const { id } = await memory.remember("writer", { title: "Pricing", body: "Buyers compare pricing first." });
    expect(store.get(id)).toBeDefined();
    expect((await memory.recall("writer", "pricing")).map((entry) => entry.id)).toEqual([id]);
    expect(await memory.forget("writer", "x")).toBe(false);
    expect(report.mock.calls.map(([, detail]) => detail)).toEqual([
      { operation: "remember", agentId: "writer" },
      { operation: "recall", agentId: "writer" },
      { operation: "forget", agentId: "writer" },
    ]);
    expect(report.mock.calls[0]![0]).toBeInstanceOf(Error);
  });
});

describe("createAgentMemoryHttpClient", () => {
  it("speaks to /api/workforce/memory through the shared fetchJson", async () => {
    const fetchJson = vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === "POST") return { status: 201, body: { id: "Tone" } };
      if (init?.method === "DELETE") return { status: 200, body: { deleted: true } };
      return { status: 200, body: { entries: [{ id: "Tone", title: "Tone", body: "warm" }] } };
    });
    const http = createAgentMemoryHttpClient({ fetchJson });
    const who = { scope: "app-1", agentId: "writer" };
    expect(await http.recall(who, "tone", 3)).toEqual([{ id: "Tone", title: "Tone", body: "warm" }]);
    expect(fetchJson.mock.calls[0]![0]).toBe("/api/workforce/memory?scope=app-1&agent=writer&q=tone&limit=3");
    expect(await http.remember(who, { title: "Tone", body: "warm", kind: "note" })).toEqual({ id: "Tone" });
    expect(JSON.parse(fetchJson.mock.calls[1]![1]!.body as string)).toEqual({ scope: "app-1", agent: "writer", title: "Tone", body: "warm", kind: "note" });
    expect(await http.forget(who, "Tone")).toBe(true);
    expect(fetchJson.mock.calls[2]![0]).toBe("/api/workforce/memory?scope=app-1&agent=writer&id=Tone");
  });

  it("throws on a non-2xx answer so the adapter reports it", async () => {
    const http = createAgentMemoryHttpClient({ fetchJson: async () => ({ status: 401, body: null }) });
    await expect(http.recall({ scope: "a", agentId: "b" }, "q")).rejects.toThrow("failed (401)");
  });
});

describe("host relay wiring", () => {
  it("isAgentMemoryClient recognises the shape; relayAgentMemory needs the relay's platformFetch", async () => {
    expect(isAgentMemoryClient(client())).toBe(true);
    expect(isAgentMemoryClient({ recall: 1 })).toBe(false);
    expect(relayAgentMemory({ forwardAi: () => undefined })).toBeUndefined();
    const platformFetch = vi.fn(async () => ({ status: 200, body: { entries: [] } }));
    await relayAgentMemory({ platformFetch })!.recall({ scope: "a", agentId: "b" }, "q");
    expect(platformFetch).toHaveBeenCalledWith({ path: "/api/workforce/memory?scope=a&agent=b&q=q", method: "GET" });
  });
});

const MANIFEST: WorkforceManifest = { name: "Blog", agents: { writer: { role: "writer", tools: [], memory: "writer-notes" } }, capabilities: { workforce: { autonomy: "supervised" } } };
const model: ModelTransport = { complete: async () => ({ content: "done" }) } as unknown as ModelTransport;
const environment = (() => ({})) as unknown as () => EnvironmentToolPort;

describe("createWorkforceMemory", () => {
  const wire = (over: { client?: AgentMemoryClient; injected?: ReturnType<typeof createHostAgentMemory> } = {}) => {
    const knowledge = createKnowledgeStore();
    const onError = vi.fn();
    return { onError, knowledge, ...createWorkforceMemory({ ...over, scope: "p1", knowledge, namespaceOf: () => "notes", isAgent: (id) => id === "writer", onError }) };
  };

  it("regression: recall lines come from the platform memory, only for the workforce's own agents", async () => {
    const platform = client({ recall: vi.fn(async () => [{ id: "k1", title: "Tone", body: "warm" }]) });
    const { recallLines } = wire({ client: platform });
    expect(await recallLines("writer", "tone")).toEqual(["[memory k1] Tone — warm"]);
    expect(await recallLines("stranger", "tone")).toEqual([]);
    expect(await recallLines(undefined, "tone")).toEqual([]);
  });

  it("regression: a memory that cannot be read is reported and the run goes on without it", async () => {
    const { recallLines, onError } = wire({ injected: { recall: async () => { throw new Error("boom"); }, remember: async () => ({ id: "x" }) } });
    expect(await recallLines("writer", "q")).toEqual([]);
    expect(onError).toHaveBeenCalledWith("writer", "boom");
  });

  it("mirrors a private write to the platform only when connected and not injected, and reports a failure", async () => {
    const platform = client({ remember: vi.fn(async () => { throw new Error("401"); }) });
    const connected = wire({ client: platform });
    connected.rememberPrivate!("writer", { title: "T", body: "b" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(connected.onError).toHaveBeenCalledWith("writer", "remember: 401");
    expect(wire({}).rememberPrivate).toBeUndefined();
    expect(wire({ client: platform, injected: { recall: async () => [], remember: async () => ({ id: "x" }) } }).rememberPrivate).toBeUndefined();
  });
});

describe("createWorkforce memory", () => {
  const build = (deps: Partial<Parameters<typeof createWorkforce>[0]>) =>
    createWorkforce({ org: readWorkforce(MANIFEST), model, environment, correlation: { environmentId: "local", runtimeId: "app-1" }, ...deps });

  it("regression: workforce memory uses agent_memory scope agent when the host is connected", async () => {
    const platform = client();
    const workforce = build({ memoryClient: platform, memoryScope: "app-1" });
    await workforce.memory.recall("writer", "tone");
    expect(platform.recall).toHaveBeenCalledWith({ scope: "app-1", agentId: "writer" }, "tone", undefined);
  });

  it("keeps the host store when no client is given", async () => {
    const workforce = build({});
    const { id } = await workforce.memory.remember("writer", { title: "Tone", body: "warm" });
    expect(workforce.knowledge.get(id)).toMatchObject({ namespace: "writer-notes" });
  });

  it("regression: a failed platform call is a runtime.error event, and the host store answers", async () => {
    const platform = client({ recall: vi.fn(async () => { throw new Error("db down"); }) });
    const workforce = build({ memoryClient: platform });
    expect(await workforce.memory.recall("writer", "tone")).toEqual([]);
    expect(workforce.events.history().find((event) => event.type === "runtime.error")).toMatchObject({ where: "memory", agentId: "writer" });
  });
});
