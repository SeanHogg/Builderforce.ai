import {
  ChannelType,
  MessageReactionAddListener,
  MessageReactionRemoveListener,
} from "@buape/carbon";
import { GatewayDispatchEvents } from "discord-api-types/v10";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { enqueueSystemEvent } = vi.hoisted(() => ({ enqueueSystemEvent: vi.fn() }));

vi.mock("../../infra/system-events.js", () => ({ enqueueSystemEvent }));
vi.mock("../../routing/resolve-route.js", () => ({
  resolveAgentRoute: vi.fn(() => ({ sessionKey: "discord:acc-1:dm:user-1" })),
}));

import { DiscordReactionListener, DiscordReactionRemoveListener } from "./reaction-listeners.js";

function makeParams() {
  return {
    cfg: {} as ReturnType<typeof import("../../config/config.js").loadConfig>,
    accountId: "acc-1",
    runtime: {} as import("../../runtime.js").RuntimeEnv,
    botUserId: "bot-1",
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    } as unknown as ReturnType<typeof import("../../logging/subsystem.js").createSubsystemLogger>,
  };
}

function makeDmReaction() {
  return {
    channel_id: "dm-1",
    message_id: "msg-1",
    emoji: { name: "👍", id: null },
    user: { id: "user-1", bot: false, username: "u", discriminator: "0" },
    message: {
      fetch: vi.fn(async () => ({ author: { id: "bot-1", username: "bot", discriminator: "0" } })),
    },
  } as unknown as Parameters<DiscordReactionListener["handle"]>[0];
}

const dmClient = {
  fetchChannel: vi.fn(async () => ({ type: ChannelType.DM })),
} as unknown as Parameters<DiscordReactionListener["handle"]>[1];

describe("Discord reaction listeners (one mixin, parameterised by action)", () => {
  beforeEach(() => {
    enqueueSystemEvent.mockClear();
  });

  it.each([
    {
      name: "add",
      create: () => new DiscordReactionListener(makeParams()),
      type: GatewayDispatchEvents.MessageReactionAdd,
      action: "added",
      base: MessageReactionAddListener,
    },
    {
      name: "remove",
      create: () => new DiscordReactionRemoveListener(makeParams()),
      type: GatewayDispatchEvents.MessageReactionRemove,
      action: "removed",
      base: MessageReactionRemoveListener,
    },
  ])(
    "regression: the $name listener keeps its Carbon event type, parseRawData and action",
    async ({ create, type, action, base }) => {
      const listener = create();

      expect(listener).toBeInstanceOf(base);
      expect(listener.type).toBe(type);
      expect(listener.parseRawData).toBe(base.prototype.parseRawData);

      await listener.handle(makeDmReaction(), dmClient);

      expect(enqueueSystemEvent).toHaveBeenCalledOnce();
      const [text, opts] = enqueueSystemEvent.mock.calls[0] as [string, { contextKey: string }];
      expect(text).toContain(`Discord reaction ${action}:`);
      expect(opts.contextKey).toContain(`discord:reaction:${action}:`);
    },
  );

  it("regression: add and remove are distinct listener classes, so both register", () => {
    expect(DiscordReactionListener).not.toBe(DiscordReactionRemoveListener);
    expect(new DiscordReactionListener(makeParams()).constructor.name).toBe(
      "DiscordReactionListener",
    );
    expect(new DiscordReactionRemoveListener(makeParams()).constructor.name).toBe(
      "DiscordReactionRemoveListener",
    );
  });
});
