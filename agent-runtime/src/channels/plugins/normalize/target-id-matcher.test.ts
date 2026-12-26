import { describe, expect, it } from "vitest";
import { looksLikeDiscordTargetId } from "./discord.js";
import { looksLikeIMessageTargetId } from "./imessage.js";
import { looksLikeSlackTargetId } from "./slack.js";
import { createTargetIdMatcher } from "./target-id-matcher.js";
import { looksLikeTelegramTargetId } from "./telegram.js";
import { looksLikeWhatsAppTargetId } from "./whatsapp.js";

describe("createTargetIdMatcher", () => {
  it("trims, rejects blank text and accepts any matching pattern", () => {
    const matches = createTargetIdMatcher([/^user:/i, /^\d+$/, /^$/]);
    expect(matches("  USER:1 ")).toBe(true);
    expect(matches(" 42 ")).toBe(true);
    expect(matches("   ")).toBe(false);
    expect(matches("nope")).toBe(false);
  });
});

describe("regression: channel id checks accept the same ids as before they shared a matcher", () => {
  it.each([
    {
      name: "discord",
      check: looksLikeDiscordTargetId,
      yes: ["<@123>", "<@!123>", "USER:1", "channel:x", "discord:1", "123456"],
      no: ["", " ", "12345", "@name", "general"],
    },
    {
      name: "imessage",
      check: looksLikeIMessageTargetId,
      yes: ["SMS:+1", "imessage:a", "auto:a", "chat_id:1", "guid:x", "a@b.c", "+123", "123"],
      no: ["", "12", "bob"],
    },
    {
      name: "slack",
      check: looksLikeSlackTargetId,
      yes: ["<@U123>", "user:a", "channel:a", "Slack:a", "@bob", "#general", "C12345678"],
      no: ["", "C1234567", "X12345678", "general"],
    },
    {
      name: "telegram",
      check: looksLikeTelegramTargetId,
      yes: ["telegram:1", "TG:1", "@bob", "-100123", "123456"],
      no: ["", "12345", "a@b", "bob"],
    },
    {
      name: "whatsapp",
      check: looksLikeWhatsAppTargetId,
      yes: ["whatsapp:1", "1@g.us", "+123", "123"],
      no: ["", "12", "bob"],
    },
  ])("$name", ({ check, yes, no }) => {
    expect(yes.filter((id) => !check(id))).toEqual([]);
    expect(no.filter((id) => check(id))).toEqual([]);
  });
});
