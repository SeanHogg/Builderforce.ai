/** The sign-off check reads each call's arguments through THE shared argument rule (`parseToolArgs`), not a private copy. */
import { describe, expect, it } from "vitest";
import type { RunMessage } from "../../src/contract.js";
import { signoffRecorded } from "../../src/policy/finish/index.js";

const REQUIRED = { roleKey: "code-reviewer" };

describe("signoffRecorded arguments", () => {
  it("regression: a call with malformed arguments reads as {} (no slot) and the scan goes on to the valid sign-off after it", () => {
    const messages: RunMessage[] = [
      { role: "assistant", content: "", toolCalls: [{ id: "bad", name: "builtin_kanban_signoff", arguments: "{\"roleKey\": \"code-rev" }] },
      { role: "tool", toolCallId: "bad", content: JSON.stringify({ ok: true }) },
      { role: "assistant", content: "", toolCalls: [{ id: "good", name: "builtin_kanban_signoff", arguments: JSON.stringify({ roleKey: "code-reviewer" }) }] },
      { role: "tool", toolCallId: "good", content: JSON.stringify({ ok: true }) },
    ];
    expect(signoffRecorded(messages.slice(0, 2), REQUIRED)).toBe(false);
    expect(signoffRecorded(messages, REQUIRED)).toBe(true);
  });
});
