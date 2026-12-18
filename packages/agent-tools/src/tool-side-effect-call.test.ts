/** `isMutatingToolCall` (the per-call verdict, host-catalog semantics now owned here) and `isWorkingTreeWriteTool`. */
import { describe, expect, it } from "vitest";
import { isMutatingToolCall, isWorkingTreeWriteTool } from "./tool-side-effect.js";

describe("isWorkingTreeWriteTool", () => {
  it("is the file-writing catalog tools only", () => {
    for (const name of ["write_file", "edit_file", "delete_file"]) expect(isWorkingTreeWriteTool(name)).toBe(true);
    for (const name of ["read_file", "git_commit", "run_command", "write"]) expect(isWorkingTreeWriteTool(name)).toBe(false);
  });
});

describe("isMutatingToolCall", () => {
  it("answers shared-catalog names from the catalog", () => {
    expect(isMutatingToolCall("read_file", {})).toBe(false);
    expect(isMutatingToolCall("write_file", {})).toBe(true);
  });

  it("treats the generic on-prem writers as mutating regardless of args", () => {
    for (const name of ["write", "edit", "apply_patch", "exec", "bash", "sessions_send"]) expect(isMutatingToolCall(name, {})).toBe(true);
  });

  it("process mutates only by a writing action", () => {
    expect(isMutatingToolCall("process", { action: "send-keys" })).toBe(true);
    expect(isMutatingToolCall("process", { action: "kill" })).toBe(true);
    expect(isMutatingToolCall("process", { action: "poll" })).toBe(false);
    expect(isMutatingToolCall("process", {})).toBe(false);
  });

  it("message mutates by action or by carrying a body", () => {
    expect(isMutatingToolCall("message", { action: "react" })).toBe(true);
    expect(isMutatingToolCall("message", { content: "hi" })).toBe(true);
    expect(isMutatingToolCall("message", { message: "hi" })).toBe(true);
    expect(isMutatingToolCall("message", { action: "list" })).toBe(false);
  });

  it("session_status mutates only when it sets a model", () => {
    expect(isMutatingToolCall("session_status", { model: "x" })).toBe(true);
    expect(isMutatingToolCall("session_status", { model: "  " })).toBe(false);
    expect(isMutatingToolCall("session_status", {})).toBe(false);
  });

  it("nodes mutates unless the action is list", () => {
    expect(isMutatingToolCall("nodes", { action: "list" })).toBe(false);
    expect(isMutatingToolCall("nodes", { action: "restart" })).toBe(true);
    expect(isMutatingToolCall("nodes", {})).toBe(true);
  });

  it("action-dispatched host tools clear on a read-only action only", () => {
    expect(isMutatingToolCall("cron", { action: "list" })).toBe(false);
    expect(isMutatingToolCall("cron", { action: "add" })).toBe(true);
    expect(isMutatingToolCall("canvas", { action: "status" })).toBe(false);
    expect(isMutatingToolCall("demo_actions", { action: "get" })).toBe(false);
  });

  it("names that message or send mutate; host read-only names and unknowns follow the classifier", () => {
    expect(isMutatingToolCall("message_user", {})).toBe(true);
    expect(isMutatingToolCall("email_send", {})).toBe(true);
    expect(isMutatingToolCall("grep", {})).toBe(false);
    expect(isMutatingToolCall("totally_unknown", {})).toBe(true);
    expect(isMutatingToolCall("Process ", { action: "write" })).toBe(true);
  });
});
