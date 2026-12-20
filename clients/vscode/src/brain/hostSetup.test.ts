import { describe, expect, it, vi } from "vitest";
import { createBrainRunHost } from "./brainRunHost";
import { freshChatId, ports, sink, start } from "./brainRunHostTestKit";
import { catalogIdentity, localRunIdentity } from "./runIdentity";

function hold<T>() {
  let release!: (value: T) => void;
  const promise = new Promise<T>(resolve => { release = resolve; });
  return { promise, release };
}

describe("concurrent host setup", () => {
  it("regression: a failed policy starts no other work, including checkout resolution", async () => {
    const unexpected = vi.fn(async () => undefined);
    const host = createBrainRunHost(ports({
      script: [], policyGates: async () => { throw new Error("policy unavailable"); },
      defaultRepo: unexpected, directives: unexpected, grounding: unexpected, modelChoice: async () => { await unexpected(); return {}; },
    }));
    const events = sink();
    host.attach(events);
    try {
      await start(freshChatId(), host);
      expect(unexpected).not.toHaveBeenCalled();
      expect(events.frames.some(frame => frame.type === "run.failed")).toBe(true);
    } finally { host.dispose(); }
  });

  it("regression: only directives hold the catalog while model, grounding and identity are pending", async () => {
    const directives = hold<undefined>();
    const others = hold<undefined>();
    const grounding = vi.fn(() => others.promise);
    const modelChoice = vi.fn(async () => { await others.promise; return {}; });
    const chatIdentity = vi.fn(async () => { await others.promise; return { serverChatId: 88 }; });
    const tools = vi.fn(async () => []);
    const host = createBrainRunHost({
      ...ports({ script: [{ text: "ok" }], directives: () => directives.promise, grounding, modelChoice, chatIdentity }),
      tools,
    });
    const running = start(freshChatId(), host);
    try {
      await vi.waitFor(() => expect(modelChoice).toHaveBeenCalledOnce());
      expect(grounding).toHaveBeenCalledOnce();
      expect(chatIdentity).toHaveBeenCalledOnce();
      expect(tools).not.toHaveBeenCalled();
      directives.release(undefined);
      await vi.waitFor(() => expect(tools).toHaveBeenCalledOnce());
    } finally {
      directives.release(undefined);
      others.release(undefined);
      await running;
      host.dispose();
    }
  });

  it("regression: Stop while directives are pending skips the catalog and the model call", async () => {
    const directives = hold<undefined>();
    const tools = vi.fn(async () => []);
    const stream = vi.fn();
    const entered = vi.fn(() => directives.promise);
    const host = createBrainRunHost({
      ...ports({ script: [], directives: entered }), tools, stream: async () => stream,
    });
    const key = freshChatId();
    const running = start(key, host);
    try {
      await vi.waitFor(() => expect(entered).toHaveBeenCalledOnce());
      host.stop(key);
      directives.release(undefined);
      await running;
      expect(tools).not.toHaveBeenCalled();
      expect(stream).not.toHaveBeenCalled();
    } finally {
      directives.release(undefined);
      await running;
      host.dispose();
    }
  });
});

describe("local chat setup", () => {
  it("regression: a new chat starts before its network bind and its first chat tool waits for that binding", async () => {
    const pending = hold<number>();
    const chat = localRunIdentity({
      serverIdFor: async () => undefined, clientIdFor: async () => "local-3", bind: () => pending.promise,
    }, 3);
    const tool = catalogIdentity(3, chat);
    expect(await chat).toMatchObject({ serverChatId: null, clientChatId: "local-3" });
    expect(tool.serverChatId).toBeNull();
    const bound = tool.serverChatIdNow!();
    pending.release(44);
    expect(await bound).toBe(44);
    expect(tool.serverChatId).toBe(44);
    expect(tool.clientChatId).toBe("local-3");
  });

  it("regression: a failed local read never promotes a view key to a server chat", async () => {
    const bind = vi.fn();
    const identity = await localRunIdentity({
      serverIdFor: async () => { throw new Error("offline"); }, clientIdFor: async () => "local-3", bind,
    }, 3);
    expect(identity).toEqual({ serverChatId: null });
    expect(bind).not.toHaveBeenCalled();
  });

  it("regression: a late mapping cannot change a timed-out binding", async () => {
    vi.useFakeTimers();
    try {
      const pending = hold<number>();
      const chat = localRunIdentity({
        serverIdFor: async () => undefined, clientIdFor: async () => "local-3", bind: () => pending.promise,
      }, 3, 50);
      const tool = catalogIdentity(3, chat);
      await vi.advanceTimersByTimeAsync(51);
      pending.release(99);
      expect(await tool.serverChatIdNow!()).toBeUndefined();
      expect(tool.serverChatId).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it("uses an existing server mapping without creating another", async () => {
    const bind = vi.fn();
    expect(await localRunIdentity({
      serverIdFor: async () => 33, clientIdFor: async () => "local-3", bind,
    }, 3)).toEqual({ serverChatId: 33, clientChatId: "local-3" });
    expect(bind).not.toHaveBeenCalled();
  });
});
