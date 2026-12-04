import { describe, expect, it } from "vitest";
import { LOCAL_AGENT_SESSIONS_CAP, LOCAL_AGENT_SESSIONS_KEY, LocalAgentSessions, type SessionMemento } from "./localAgentSessions";

function fakeMemento(initial?: unknown): SessionMemento & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>(initial === undefined ? [] : [[LOCAL_AGENT_SESSIONS_KEY, initial]]);
  return {
    store,
    get: <T>(key: string) => store.get(key) as T | undefined,
    update: async (key, value) => void store.set(key, value),
  };
}

describe("LocalAgentSessions", () => {
  it("remembers a chat's session for the agent that made it", async () => {
    const sessions = new LocalAgentSessions(fakeMemento());
    expect(sessions.get(1, "codex")).toBeUndefined();
    await sessions.set(1, "codex", "s-1");
    expect(sessions.get(1, "codex")).toBe("s-1");
  });

  it("gives a chat moved to another agent no session, until that agent's turn is stored", async () => {
    const sessions = new LocalAgentSessions(fakeMemento());
    await sessions.set(1, "codex", "s-1");
    expect(sessions.get(1, "kimi")).toBeUndefined();
    await sessions.set(1, "kimi", "k-1");
    expect(sessions.get(1, "kimi")).toBe("k-1");
    expect(sessions.get(1, "codex")).toBeUndefined();
  });

  it("replaces a chat's entry rather than duplicating it", async () => {
    const memento = fakeMemento();
    const sessions = new LocalAgentSessions(memento);
    await sessions.set(1, "codex", "a");
    await sessions.set(1, "codex", "b");
    expect(memento.store.get(LOCAL_AGENT_SESSIONS_KEY)).toEqual([{ chatId: 1, agentId: "codex", sessionId: "b" }]);
  });

  it("caps the list, dropping the oldest chats first", async () => {
    const sessions = new LocalAgentSessions(fakeMemento());
    for (let chat = 1; chat <= LOCAL_AGENT_SESSIONS_CAP + 5; chat++) await sessions.set(chat, "codex", `s-${chat}`);
    expect(sessions.get(1, "codex")).toBeUndefined();
    expect(sessions.get(5, "codex")).toBeUndefined();
    expect(sessions.get(6, "codex")).toBe("s-6");
    expect(sessions.get(LOCAL_AGENT_SESSIONS_CAP + 5, "codex")).toBe(`s-${LOCAL_AGENT_SESSIONS_CAP + 5}`);
  });

  it("keeps a chat that is used again when older ones are dropped", async () => {
    const sessions = new LocalAgentSessions(fakeMemento());
    await sessions.set(1, "codex", "first");
    for (let chat = 2; chat <= LOCAL_AGENT_SESSIONS_CAP; chat++) await sessions.set(chat, "codex", `s-${chat}`);
    await sessions.set(1, "codex", "again");
    await sessions.set(999, "codex", "new");
    expect(sessions.get(1, "codex")).toBe("again");
    expect(sessions.get(2, "codex")).toBeUndefined();
  });

  it("ignores malformed stored data", () => {
    expect(new LocalAgentSessions(fakeMemento("garbage")).get(1, "codex")).toBeUndefined();
    expect(new LocalAgentSessions(fakeMemento([null, { chatId: "1" }, { chatId: 1, agentId: "codex", sessionId: "ok" }])).get(1, "codex")).toBe("ok");
  });
});
