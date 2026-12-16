/** A stored assistant row's tool calls are read back through THE shared argument rule (`parseToolArgs`), not a private copy. */
import { describe, expect, it } from "vitest";
import type { RunMessage } from "@builderforce/agent-run";
import { toAgentMessage, type RowContext } from "./channelMessages.js";

describe("toAgentMessage tool-call arguments", () => {
  it("regression: malformed or non-object arguments read as {} and the rest of the row still converts", () => {
    const row = {
      role: "assistant",
      content: "",
      toolCalls: [
        { id: "a", name: "list_files", arguments: "{\"cut off" },
        { id: "b", name: "list_files", arguments: "[1]" },
        { id: "c", name: "read_file", arguments: "{\"path\":\"x\"}" },
      ],
    } as unknown as RunMessage;
    const ctx = { model: {}, toolNames: new Map<string, string>() } as unknown as RowContext;
    const message = toAgentMessage(row, ctx) as { content: Array<{ type: string; id?: string; arguments?: unknown }> };
    expect(message.content.filter((b) => b.type === "toolCall").map((b) => [b.id, b.arguments])).toEqual([
      ["a", {}],
      ["b", {}],
      ["c", { path: "x" }],
    ]);
    expect(ctx.toolNames.get("c")).toBe("read_file");
  });
});
