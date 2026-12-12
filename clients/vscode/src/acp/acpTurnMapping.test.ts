/**
 * The ACP runtime client's pure halves: the person's answer to the approval modal becomes the runtime's matching
 * permission option (never one it did not offer), and the runtime's session updates become the same chat output the
 * in-process turn writes.
 */

import { describe, expect, it, vi } from "vitest";
import type { PermissionOption, SessionUpdate } from "@agentclientprotocol/sdk";
import { changesFiles, permissionResponseFor, sessionUpdateWriter } from "./acpTurnMapping";
import { toolResultLine } from "../chat/turnSink";

const OPTIONS: PermissionOption[] = [
  { optionId: "always", kind: "allow_always", name: "Always allow" },
  { optionId: "once", kind: "allow_once", name: "Allow" },
  { optionId: "no", kind: "reject_once", name: "Reject" },
  { optionId: "never", kind: "reject_always", name: "Never" },
];

describe("changesFiles", () => {
  it("is true for edit, delete and move; false for other, null and missing kinds", () => {
    for (const kind of ["edit", "delete", "move"] as const) expect(changesFiles({ kind })).toBe(true);
    for (const kind of ["read", "execute", null, undefined] as const) expect(changesFiles({ kind })).toBe(false);
    expect(changesFiles({})).toBe(false);
  });
});

describe("permissionResponseFor", () => {
  it("selects the allow_once option for Apply", () => {
    expect(permissionResponseFor("apply", OPTIONS)).toEqual({ outcome: { outcome: "selected", optionId: "once" } });
  });

  it("selects the reject_once option for Skip", () => {
    expect(permissionResponseFor("skip", OPTIONS)).toEqual({ outcome: { outcome: "selected", optionId: "no" } });
  });

  it("answers cancelled for a dismissed prompt", () => {
    expect(permissionResponseFor("cancelled", OPTIONS)).toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("answers cancelled rather than choosing an option the runtime did not offer", () => {
    const alwaysOnly = OPTIONS.filter((o) => o.kind.endsWith("_always"));
    expect(permissionResponseFor("apply", alwaysOnly)).toEqual({ outcome: { outcome: "cancelled" } });
    expect(permissionResponseFor("skip", alwaysOnly)).toEqual({ outcome: { outcome: "cancelled" } });
  });
});

describe("sessionUpdateWriter", () => {
  function writer() {
    const sink = { markdown: vi.fn(), progress: vi.fn(), button: vi.fn() };
    return { sink, write: sessionUpdateWriter(sink) };
  }

  it("streams the agent's text as markdown", () => {
    const { sink, write } = writer();
    write({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } });
    expect(sink.markdown).toHaveBeenCalledWith("hello");
  });

  it("shows a starting tool call as progress and its finish as the in-process turn's result line", () => {
    const { sink, write } = writer();
    write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Edit src/a.ts", status: "in_progress" });
    write({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    expect(sink.progress).toHaveBeenCalledWith("Edit src/a.ts");
    expect(sink.markdown).toHaveBeenCalledWith(toolResultLine("Edit src/a.ts", true));
  });

  it("marks a failed tool call, using an updated title", () => {
    const { sink, write } = writer();
    write({ sessionUpdate: "tool_call", toolCallId: "t2", title: "Run tests" });
    write({ sessionUpdate: "tool_call_update", toolCallId: "t2", title: "Run pnpm test", status: "failed" });
    expect(sink.markdown).toHaveBeenCalledWith(toolResultLine("Run pnpm test", false));
  });

  it("writes nothing for updates the chat view does not render", () => {
    const { sink, write } = writer();
    write({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking" } } as SessionUpdate);
    write({ sessionUpdate: "tool_call_update", toolCallId: "t3", status: "in_progress" });
    expect(sink.markdown).not.toHaveBeenCalled();
    expect(sink.progress).not.toHaveBeenCalled();
  });
});
