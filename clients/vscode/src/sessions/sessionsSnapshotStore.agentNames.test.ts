import { beforeEach, expect, it, vi } from "vitest";

/** The names of the agents in a chat: what the Sessions list still shows, and what is logged, when the agent lists cannot be read. */

/** What the API answers, by path; an Error is a request that fails. */
const api = vi.hoisted(() => new Map<string, unknown>());
const logLine = vi.hoisted(() => vi.fn());

vi.mock("vscode", () => ({ EventEmitter: class { event = () => ({ dispose: () => undefined }); fire() {} dispose() {} } }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine }));
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "key" }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("../project/projectNames", () => ({ getProjectNames: async () => new Map() }));
vi.mock("../bfApi/transport", () => ({
  authed: async (_secrets: unknown, path: string) => {
    const answer = api.get(path);
    if (answer instanceof Error) throw answer;
    return answer;
  },
}));
// The real pool reader; the two lists it names agents for are given.
const chats = vi.hoisted(() => ({ now: [] as unknown[] }));
vi.mock("../bfApi", async () => ({
  listAgentPool: (await import("../bfApi/brainChats")).listAgentPool,
  listBrainChats: async () => chats.now,
  listCreationSessions: async () => [],
}));

import { SessionsSnapshotStore } from "./sessionsSnapshotStore";

const chatWith = (...refs: string[]) => [{ id: 1, title: "Launch", projectId: null, participants: refs.map((ref) => ({ ref, kind: "agent" })) }];

beforeEach(() => {
  api.clear();
  logLine.mockClear();
  api.set("/api/workforce/agents/mine", [{ id: "a1", name: "Scout" }]);
  api.set("/api/workforce/agents/purchased", []);
  api.set("/api/agent-registrations", { agents: [] });
  chats.now = chatWith("a1", "a2");
});

it("regression: with one agent list down the list is still drawn, with the names that were read, and the failure is logged", async () => {
  api.set("/api/agent-registrations", new Error("offline"));
  const { chats: shown, agentNames } = await new SessionsSnapshotStore({} as never).get();
  expect(shown).toHaveLength(1);
  expect([...agentNames]).toEqual([["a1", "Scout"]]);
  expect(logLine).toHaveBeenCalledTimes(1);
  expect(logLine.mock.calls[0]![0]).toContain("offline");
});

it("regression: the area the workspace gave an agent comes with its name, and one nobody knows is left out", async () => {
  api.set("/api/workforce/agents/mine", [{ id: "a1", name: "Scout", area: "reach" }, { id: "a2", name: "Ada", area: "elsewhere" }]);
  const { agentNames, agentAreas } = await new SessionsSnapshotStore({} as never).get();
  expect([...agentNames.keys()]).toEqual(["a1", "a2"]);
  expect([...agentAreas]).toEqual([["a1", "reach"]]);
});

it("a pool with nobody in it is no failure", async () => {
  api.set("/api/workforce/agents/mine", []);
  expect((await new SessionsSnapshotStore({} as never).get()).agentNames.size).toBe(0);
  expect(logLine).not.toHaveBeenCalled();
});

it("regression: names already read stay when the lists go down", async () => {
  const store = new SessionsSnapshotStore({ get: async () => "key" } as never);
  await store.get();
  for (const path of [...api.keys()]) api.set(path, new Error("offline"));
  chats.now = chatWith("a1", "a2", "a3");
  store.refresh();
  await vi.waitFor(() => expect(store.current!.chats[0]!.participants).toHaveLength(3));
  expect([...store.current!.agentNames]).toEqual([["a1", "Scout"]]);
  expect(logLine).toHaveBeenCalledTimes(3);
  store.dispose();
});
