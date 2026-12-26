import { describe, expect, it } from "vitest";
import { extractTextCached, extractThinkingCached } from "./message-extract.ts";

describe("cached message extractors", () => {
  it("regression: text and thinking of one message are cached separately, per object", () => {
    const message = {
      role: "user",
      content: [
        { type: "text", text: "hello" },
        { type: "thinking", thinking: "plan" },
      ],
    };

    expect(extractTextCached(message)).toBe("hello");
    expect(extractThinkingCached(message)).toBe("plan");

    message.content = [];
    expect(extractTextCached(message)).toBe("hello");
    expect(extractThinkingCached(message)).toBe("plan");
    expect(extractTextCached({ ...message })).toBeNull();
  });

  it("caches a null result too", () => {
    const message: Record<string, unknown> = { role: "user" };
    expect(extractTextCached(message)).toBeNull();

    message.text = "late";
    expect(extractTextCached(message)).toBeNull();
  });
});
