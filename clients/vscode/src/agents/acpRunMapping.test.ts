import { describe, expect, it, vi } from "vitest";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { createRunUpdateMapper, promptBlocksFor, turnText, writtenPathOf } from "./acpRunMapping";

describe("writtenPathOf", () => {
  it("is the first non-empty location of an edit, delete or move", () => {
    expect(writtenPathOf("edit", [{ path: "" }, { path: "a.ts" }, { path: "b.ts" }])).toBe("a.ts");
    expect(writtenPathOf("delete", [{ path: "a.ts" }])).toBe("a.ts");
    expect(writtenPathOf("move", [{ path: "a.ts" }])).toBe("a.ts");
  });
  it("regression: a move is attributed to its destination (the last location), not the vacated source", () => {
    expect(writtenPathOf("move", [{ path: "old.ts" }, { path: "new.ts" }])).toBe("new.ts");
    expect(writtenPathOf("edit", [{ path: "old.ts" }, { path: "new.ts" }])).toBe("old.ts");
  });
  it("is undefined for execute, read, an unknown kind or no locations", () => {
    expect(writtenPathOf("execute", [{ path: "/cwd" }])).toBeUndefined();
    expect(writtenPathOf("read", [{ path: "a.ts" }])).toBeUndefined();
    expect(writtenPathOf(undefined, [{ path: "a.ts" }])).toBeUndefined();
    expect(writtenPathOf("edit", [])).toBeUndefined();
    expect(writtenPathOf("edit", undefined)).toBeUndefined();
  });
});

describe("regression: the mapper carries the written path to toolFinished", () => {
  it("takes locations from tool_call, or from a later tool_call_update", () => {
    const first = (() => { const effects = { text: vi.fn(), trace: vi.fn(), toolFinished: vi.fn() }; return { m: createRunUpdateMapper(effects), effects }; })();
    first.m.write({ sessionUpdate: "tool_call", toolCallId: "1", title: "Edit a.ts", kind: "edit", status: "completed", locations: [{ path: "a.ts" }] });
    expect(first.effects.toolFinished).toHaveBeenCalledWith(expect.objectContaining({ path: "a.ts", mutating: true }));
    const second = (() => { const effects = { text: vi.fn(), trace: vi.fn(), toolFinished: vi.fn() }; return { m: createRunUpdateMapper(effects), effects }; })();
    second.m.write({ sessionUpdate: "tool_call", toolCallId: "2", title: "Edit", kind: "edit", status: "in_progress" });
    second.m.write({ sessionUpdate: "tool_call_update", toolCallId: "2", status: "completed", locations: [{ path: "c.ts" }] });
    expect(second.effects.toolFinished).toHaveBeenCalledWith(expect.objectContaining({ path: "c.ts" }));
  });
});

function mapper() {
  const effects = { text: vi.fn(), trace: vi.fn(), toolFinished: vi.fn() };
  let clock = 1_000;
  const m = createRunUpdateMapper(effects, () => (clock += 50));
  return { m, effects };
}

const text = (t: string): SessionUpdate => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });

describe("createRunUpdateMapper", () => {
  it("streams reply text and keeps the whole reply", () => {
    const { m, effects } = mapper();
    m.write(text("Hel"));
    m.write(text("lo"));
    expect(effects.text.mock.calls).toEqual([["Hel"], ["lo"]]);
    expect(m.reply()).toBe("Hello");
  });

  it("ignores non-text message content and thoughts", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "agent_message_chunk", content: { type: "image", data: "x", mimeType: "image/png" } } as SessionUpdate);
    m.write({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking" } });
    expect(effects.text).not.toHaveBeenCalled();
    expect(effects.trace).not.toHaveBeenCalled();
    expect(m.reply()).toBe("");
  });

  it("turns a tool call into one tool trace row and one announcement when it completes", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Edit a.ts", kind: "edit", status: "in_progress", rawInput: { path: "a.ts" } });
    expect(effects.trace).not.toHaveBeenCalled();
    m.write({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed", rawOutput: "ok" });
    expect(effects.trace).toHaveBeenCalledTimes(1);
    expect(effects.trace.mock.calls[0]?.[0]).toMatchObject({ category: "tool", label: "edit_file", args: { path: "a.ts" }, result: "ok", durationMs: 50 });
    expect(effects.trace.mock.calls[0]?.[0].isError).toBeUndefined();
    expect(effects.toolFinished).toHaveBeenCalledWith({ name: "Edit a.ts", label: "Edit a.ts", mutating: true, ok: true, path: "a.ts" });
  });

  it("marks a failed tool call as an error and takes a later title from the update", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Run", kind: "execute" });
    m.write({ sessionUpdate: "tool_call_update", toolCallId: "t1", title: "Run npm test", status: "failed" });
    expect(effects.trace.mock.calls[0]?.[0]).toMatchObject({ label: "Run npm test", isError: true, result: "failed" });
    expect(effects.toolFinished).toHaveBeenCalledWith(expect.objectContaining({ ok: false, mutating: true }));
  });

  it("finishes a tool call that arrives already completed, and treats a read as non-mutating", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "tool_call", toolCallId: "t2", title: "Read b.ts", kind: "read", status: "completed" });
    expect(effects.toolFinished).toHaveBeenCalledWith({ name: "Read b.ts", label: "Read b.ts", mutating: false, ok: true });
  });

  it("does not finish a call twice, and drops an update for a call it never saw", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "X", status: "completed" });
    m.write({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    m.write({ sessionUpdate: "tool_call_update", toolCallId: "ghost", status: "completed" });
    expect(effects.trace).toHaveBeenCalledTimes(1);
  });

  it("writes a plan as one message row", () => {
    const { m, effects } = mapper();
    m.write({
      sessionUpdate: "plan",
      entries: [
        { content: "Read the code", priority: "high", status: "completed" },
        { content: "Fix it", priority: "high", status: "in_progress" },
        { content: "Test it", priority: "low", status: "pending" },
      ],
    });
    expect(effects.trace.mock.calls[0]?.[0]).toMatchObject({ category: "message", label: "agent.plan", result: "[x] Read the code\n[~] Fix it\n[ ] Test it" });
  });

  it("flush closes unfinished tool calls as errors", () => {
    const { m, effects } = mapper();
    m.write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Slow", status: "in_progress" });
    m.flush();
    expect(effects.trace.mock.calls[0]?.[0]).toMatchObject({ label: "Slow", isError: true, result: "not finished" });
    expect(effects.toolFinished).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
    m.flush();
    expect(effects.trace).toHaveBeenCalledTimes(1);
  });
});

describe("turnText / promptBlocksFor", () => {
  it("reads a string turn as is, keeping line breaks", () => {
    expect(turnText("a\n  b")).toBe("a\n  b");
  });

  it("joins the text parts of a multimodal turn and skips images", () => {
    expect(turnText([{ type: "text", text: "one" }, { type: "image_url", image_url: { url: "data:x" } }, { type: "text", text: "two" }] as never)).toBe("one\ntwo");
  });

  it("sends inline pictures as image blocks and reports the ones it cannot send", () => {
    const skipped = vi.fn();
    const blocks = promptBlocksFor([
      { type: "text", text: "look" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
      { type: "image_url", image_url: { url: "https://x/y.png" } },
    ] as never, undefined, skipped);
    expect(blocks).toEqual([{ type: "text", text: "look" }, { type: "image", mimeType: "image/png", data: "AAAA" }]);
    expect(skipped).toHaveBeenCalledWith(1);
  });

  it("reads nothing from an absent turn", () => {
    expect(turnText(undefined)).toBe("");
  });

  it("builds the prompt from the turn, then the attached context", () => {
    expect(promptBlocksFor("fix it", "FILE a.ts ...")).toEqual([
      { type: "text", text: "fix it" },
      { type: "text", text: "FILE a.ts ..." },
    ]);
    expect(promptBlocksFor("fix it", "  ")).toEqual([{ type: "text", text: "fix it" }]);
    expect(promptBlocksFor("fix it", undefined)).toEqual([{ type: "text", text: "fix it" }]);
  });
});
