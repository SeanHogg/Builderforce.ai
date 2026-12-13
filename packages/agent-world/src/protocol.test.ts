import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, isProtocolEvent } from "./protocol.js";

describe("Protocol v1", () => {
  it("tells a protocol event from a workforce event by its version", () => {
    expect(isProtocolEvent({ type: "budget.updated", v: PROTOCOL_VERSION })).toBe(true);
    // `budget.updated` is both vocabularies' name: only the version tells them apart.
    expect(isProtocolEvent({ type: "budget.updated" })).toBe(false);
    expect(isProtocolEvent({ type: "agent.joined", v: 2 })).toBe(false);
  });
});
