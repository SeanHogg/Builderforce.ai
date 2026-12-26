import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import {
  resolveBlueBubblesGroupRequireMention,
  resolveBlueBubblesGroupToolPolicy,
  resolveGoogleChatGroupRequireMention,
  resolveGoogleChatGroupToolPolicy,
  resolveIMessageGroupRequireMention,
  resolveIMessageGroupToolPolicy,
  resolveTelegramGroupRequireMention,
  resolveTelegramGroupToolPolicy,
  resolveWhatsAppGroupRequireMention,
  resolveWhatsAppGroupToolPolicy,
} from "./group-mentions.js";

/** One group per channel, whose policy names its channel, so a mixed-up channel id shows. */
function configFor(groupId: string): BuilderForceAgentsConfig {
  const channels = ["googlechat", "whatsapp", "imessage", "bluebubbles", "telegram"];
  return {
    channels: Object.fromEntries(
      channels.map((channel) => [
        channel,
        {
          groups: {
            [groupId]: {
              requireMention: false,
              tools: { allow: [channel] },
              toolsBySender: { alice: { deny: [channel] } },
            },
          },
        },
      ]),
    ),
  } as unknown as BuilderForceAgentsConfig;
}

const RESOLVERS = [
  ["googlechat", resolveGoogleChatGroupToolPolicy, resolveGoogleChatGroupRequireMention],
  ["whatsapp", resolveWhatsAppGroupToolPolicy, resolveWhatsAppGroupRequireMention],
  ["imessage", resolveIMessageGroupToolPolicy, resolveIMessageGroupRequireMention],
  ["bluebubbles", resolveBlueBubblesGroupToolPolicy, resolveBlueBubblesGroupRequireMention],
] as const;

describe("group policies kept in channels.<channel>.groups", () => {
  it.each(RESOLVERS)(
    "regression: %s reads its own channel's group policy",
    (channel, resolveToolPolicy, resolveRequireMention) => {
      const cfg = configFor("g1");
      expect(resolveToolPolicy({ cfg, groupId: "g1" })).toEqual({ allow: [channel] });
      expect(resolveToolPolicy({ cfg, groupId: "g1", senderId: "alice" })).toEqual({
        deny: [channel],
      });
      expect(resolveRequireMention({ cfg, groupId: "g1" })).toBe(false);
      expect(resolveRequireMention({ cfg, groupId: "other" })).toBe(true);
    },
  );

  it("regression: telegram looks the group up by chat id, without the topic", () => {
    const cfg = configFor("-100123");
    const params = { cfg, groupId: "-100123:topic:7" };
    expect(resolveTelegramGroupToolPolicy(params)).toEqual({ allow: ["telegram"] });
    expect(resolveTelegramGroupRequireMention(params)).toBe(false);
  });
});
