import { describe, expect, it } from "vitest";
import { buildMentionedCardContent, buildMentionedMessage } from "./mention.js";

const ann = { openId: "ou_1", name: "Ann", key: "@_user_1" };
const bob = { openId: "ou_2", name: "Bob", key: "@_user_2" };

describe("feishu mention prefix", () => {
  it("regression: text messages start with each mention in order", () => {
    expect(buildMentionedMessage([ann, bob], "hello there")).toBe(
      '<at user_id="ou_1">Ann</at> <at user_id="ou_2">Bob</at> hello there',
    );
  });

  it("regression: card content uses the card mention format", () => {
    expect(buildMentionedCardContent([ann, bob], "**hello**")).toBe(
      "<at id=ou_1></at> <at id=ou_2></at> **hello**",
    );
  });

  it("returns the message unchanged without mentions", () => {
    expect(buildMentionedMessage([], "hello")).toBe("hello");
    expect(buildMentionedCardContent([], "hello")).toBe("hello");
  });
});
