import { beforeEach, describe, expect, it, vi } from "vitest";

/** The export and bindings frames at the host: where an exported model is written, and whom a piece can belong to, read by the real list readers. */

/** What the API answers, by path; an Error is a request that fails, and nothing is a person who is signed out. */
const api = vi.hoisted(() => new Map<string, unknown>());

vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule);
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined, getWebBaseUrl: () => "https://web.example" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));
vi.mock("../bfApi/transport", () => ({
  authed: async (_secrets: unknown, path: string) => {
    const answer = api.get(path.split("?")[0]!);
    if (answer instanceof Error) throw answer;
    return answer;
  },
}));

import type { AgentWorldRoomBindingsReply } from "../panels/agentWorldFrames";
import { disk, resetWorkspace, saveDialog, told } from "./roomWorkspace.test-util";
import { handleWorldRoomMessage } from "./worldRoomHost";

beforeEach(() => {
  api.clear();
  resetWorkspace();
});

describe("an exported 3D model", () => {
  const glb = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(8, 7)]);
  const exported = (fileName: unknown) => handleWorldRoomMessage({} as never, { type: "agentWorld.room.export", base64: glb.toString("base64"), fileName }, vi.fn());

  it("is offered under its own name, as a 3D model, in the workspace", async () => {
    await exported("upstairs.glb");
    expect(saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/upstairs.glb" }, filters: { "3D model": ["glb"] } }));
  });

  it.each(["../../etc/passwd", "office.exe", "/root/office.glb", undefined])("does not let the webview name a path or another kind of file: %s", async (fileName) => {
    await exported(fileName);
    expect(saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/office.glb" } }));
  });

  it("says which file could not be written, and why", async () => {
    saveDialog.mockResolvedValueOnce({ path: "/full/office.glb" });
    disk.refused.add("/full/office.glb");
    await expect(exported("office.glb")).resolves.toBe(true);
    expect(told.warning).toHaveBeenCalledWith("office.glb could not be saved: disk full");
    expect(disk.files.size).toBe(0);
  });
});

describe("whom a piece can belong to", () => {
  const names = (list: readonly { name: string }[]) => list.map(({ name }) => name);
  async function bindings(): Promise<AgentWorldRoomBindingsReply> {
    const respond = vi.fn();
    expect(await handleWorldRoomMessage({} as never, { type: "agentWorld.room.bindings", id: "b1" }, respond)).toBe(true);
    expect(respond).toHaveBeenCalledTimes(1);
    const [id, ok, reply] = respond.mock.calls[0]!;
    expect([id, ok]).toEqual(["b1", true]);
    return reply;
  }

  beforeEach(() => {
    api.set("/api/roster/team", { members: [{ kind: "human", id: "u1", name: "Ada" }, { kind: "agent", id: "a1", name: "Scribe" }] });
    api.set("/api/workforce/agents/mine", [{ id: 7, name: "Scout" }]);
    api.set("/api/workforce/agents/purchased", []);
    api.set("/api/agent-registrations", { agents: [] });
    api.set("/api/meetings", { meetings: [{ meeting: { id: "m1", title: "Weekly" }, attendees: [] }] });
    api.set("/api/creation-sessions", { sessions: [{ id: "s1", title: "Launch plan", revision: 1 }] });
  });

  it("is the account's people, agents, meetings and sessions, each under its own name", async () => {
    const { choices, incomplete } = await bindings();
    expect(choices.person).toEqual([{ id: "u1", name: "Ada" }]);
    expect(names(choices.agent)).toEqual(["Scout"]);
    expect(choices.meeting).toEqual([{ id: "m1", name: "Weekly" }]);
    expect(choices.session).toEqual([{ id: "s1", name: "Launch plan" }]);
    expect(incomplete).toBe(false);
  });

  it.each([
    ["/api/roster/team", "person"], ["/api/meetings", "meeting"], ["/api/creation-sessions", "session"],
  ] as const)("when %s cannot be read, the other lists are whole and the reply says one is missing", async (path, kind) => {
    api.set(path, new Error("offline"));
    const { choices, incomplete } = await bindings();
    expect(incomplete).toBe(true);
    const sizes = Object.entries(choices).map(([of, list]) => [of, list.length]);
    expect(Object.fromEntries(sizes)).toEqual({ person: 1, agent: 1, meeting: 1, session: 1, [kind]: 0 });
  });

  const AGENT_LISTS = ["/api/workforce/agents/mine", "/api/workforce/agents/purchased", "/api/agent-registrations"];

  it.each([
    ["/api/workforce/agents/mine", ["Helper", "Runner"]],
    ["/api/workforce/agents/purchased", ["Scout", "Runner"]],
    ["/api/agent-registrations", ["Scout", "Helper"]],
  ])("regression: when only %s cannot be read, the other agents are offered and the reply says some are missing", async (path, left) => {
    api.set("/api/workforce/agents/purchased", [{ id: 8, name: "Helper" }]);
    api.set("/api/agent-registrations", { agents: [{ id: 9, name: "Runner" }] });
    api.set(path, new Error("offline"));
    const { choices, incomplete } = await bindings();
    expect(names(choices.agent)).toEqual(left);
    expect(incomplete).toBe(true);
  });

  it("regression: when no agent list can be read, that is a missing list and not an account without agents", async () => {
    for (const path of AGENT_LISTS) api.set(path, new Error("offline"));
    const { choices, incomplete } = await bindings();
    expect(choices.agent).toEqual([]);
    expect(names(choices.person)).toEqual(["Ada"]);
    expect(incomplete).toBe(true);
  });

  it("an account without agents is complete", async () => {
    api.set("/api/workforce/agents/mine", []);
    const { choices, incomplete } = await bindings();
    expect(choices.agent).toEqual([]);
    expect(incomplete).toBe(false);
  });

  it("is nobody while signed out, which is not a failure", async () => {
    api.clear();
    expect(await bindings()).toEqual({ choices: { person: [], agent: [], meeting: [], session: [] }, incomplete: false });
  });
});
