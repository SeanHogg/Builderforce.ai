import { describe, expect, it } from "vitest";
import { createAgentConversation, restoredPrelude, RESTORED_TURNS, type ConversationTurn } from "./conversation.js";
import { createDispatch } from "./dispatch.js";

const turn = (role: ConversationTurn["role"], content: string, at = 1): ConversationTurn => ({ role, content, at });

describe("restoredPrelude", () => {
  it("renders the saved turns oldest first, tool turns by tool name", () => {
    const text = restoredPrelude([turn("user", "plan it"), { ...turn("tool", "ok"), toolName: "fs.read" }, turn("assistant", "done")]);
    expect(text).toBe("Your earlier conversation (restored after a restart, oldest first):\nuser: plan it\ntool fs.read: ok\nassistant: done\n\n");
  });

  it("keeps only the newest turns and says nothing for an empty conversation", () => {
    const many = Array.from({ length: RESTORED_TURNS + 5 }, (_, i) => turn("user", `t${i}`));
    const text = restoredPrelude(many)!;
    expect(text).not.toContain("user: t0\n");
    expect(text).toContain(`t${RESTORED_TURNS + 4}`);
    expect(restoredPrelude([])).toBeUndefined();
  });
});

describe("createAgentConversation", () => {
  it("is absent without a sink and without restored turns", () => {
    expect(createAgentConversation(undefined, undefined)).toBeUndefined();
  });

  it("records each turn with its time through the sink", () => {
    const written: Array<[string, ConversationTurn]> = [];
    const port = createAgentConversation({ append: async (agentId, t) => void written.push([agentId, t]) }, undefined, () => 42)!;
    port.record("lead", { role: "user", content: "hi" });
    expect(written).toEqual([["lead", { role: "user", content: "hi", at: 42 }]]);
  });

  it("hands a restored conversation over once per agent", () => {
    const port = createAgentConversation(undefined, { lead: [turn("user", "before")] })!;
    expect(port.prelude("lead")).toContain("user: before");
    expect(port.prelude("lead")).toBeUndefined();
    expect(port.prelude("other")).toBeUndefined();
  });
});

describe("dispatch with a conversation", () => {
  it("regression: durable transcripts are restored after a restart (the run starts after the saved conversation) and every turn is recorded", async () => {
    const recorded: Array<[string, string, string]> = [];
    const conversation = createAgentConversation(
      { append: async (agentId, t) => void recorded.push([agentId, t.role, t.content]) },
      { lead: [turn("user", "earlier task"), turn("assistant", "earlier answer")] },
    );
    const started: string[] = [];
    const agent = { id: "lead", role: "lead" } as never;
    const events: unknown[] = [];
    const dispatch = createDispatch({
      log: { emit: (e: unknown) => void events.push(e) } as never,
      limits: { concurrentRuns: 1, assignments: 10, eventDepth: 4, approvalTimeoutMs: 1000 },
      agents: new Map([["lead", agent]]),
      assignments: [],
      correlation: { environmentId: "e", runtimeId: "r" },
      nextId: (prefix: string) => `${prefix}-1`,
      spend: () => ({ admission: () => "admit", wasRefused: () => false, releaseRun() {}, forgetRun() {}, suspended: () => false }) as never,
      host: () => ({
        start: async (_id: string, request: { task: string }) => {
          started.push(request.task);
          return { runId: "run-1" };
        },
        settled: async () => ({ kind: "finished", output: "all done" }),
        cancel: async () => undefined,
      }) as never,
      checkpoint: async () => undefined,
      conversation,
    });
    dispatch.assign("lead", "new task", "host");
    for (let i = 0; i < 50 && recorded.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(started[0]).toContain("Your earlier conversation");
    expect(started[0]).toContain("user: earlier task");
    expect(started[0]).toContain("new task");
    expect(recorded).toEqual([
      ["lead", "user", "new task"],
      ["lead", "assistant", "all done"],
    ]);
  });
});
