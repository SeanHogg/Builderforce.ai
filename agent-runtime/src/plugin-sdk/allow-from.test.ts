import { describe, expect, it } from "vitest";
import { createChatSenderAllowCheck } from "./allow-from.js";

describe("createChatSenderAllowCheck", () => {
  const isAllowed = createChatSenderAllowCheck({
    normalizeSender: (sender) => sender.trim().toLowerCase(),
    parseAllowTarget: (entry) =>
      entry.startsWith("chat:")
        ? { kind: "chat_id" as const, chatId: Number(entry.slice("chat:".length)) }
        : { kind: "handle" as const, handle: entry.toLowerCase() },
  });

  it("allows everyone for an empty list or a wildcard", () => {
    expect(isAllowed({ allowFrom: [], sender: "bob" })).toBe(true);
    expect(isAllowed({ allowFrom: [" * "], sender: "bob" })).toBe(true);
  });

  it("matches with the channel's own parsers", () => {
    expect(isAllowed({ allowFrom: ["BOB"], sender: " Bob " })).toBe(true);
    expect(isAllowed({ allowFrom: ["chat:7"], sender: "eve", chatId: 7 })).toBe(true);
  });

  it("blocks senders and chats that are not listed", () => {
    expect(isAllowed({ allowFrom: ["bob"], sender: "eve" })).toBe(false);
    expect(isAllowed({ allowFrom: ["chat:7"], sender: "eve", chatId: 8 })).toBe(false);
    expect(isAllowed({ allowFrom: ["chat:7"], sender: "eve" })).toBe(false);
  });
});
