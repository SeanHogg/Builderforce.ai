import { describe, expect, it } from "vitest";
import { isMutatingToolCall } from "./tool-side-effect.js";

describe("isMutatingToolCall: the *_actions branch precedes the message_/send name rule", () => {
  it("regression: message_actions {action:list} is a read", () => {
    expect(isMutatingToolCall("message_actions", { action: "list" })).toBe(false);
  });

  it("regression: send_foo_actions {action:list} is a read", () => {
    expect(isMutatingToolCall("send_foo_actions", { action: "list" })).toBe(false);
  });

  it("regression: an *_actions tool with a writing (or no) action still mutates", () => {
    expect(isMutatingToolCall("message_actions", { action: "send" })).toBe(true);
    expect(isMutatingToolCall("send_foo_actions", {})).toBe(true);
  });

  it("regression: message_send {} is mutating", () => {
    expect(isMutatingToolCall("message_send", {})).toBe(true);
  });
});
