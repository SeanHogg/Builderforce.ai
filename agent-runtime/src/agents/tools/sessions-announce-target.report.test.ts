import { beforeEach, describe, expect, it, vi } from "vitest";

const { callGateway, logCaughtError } = vi.hoisted(() => ({
  callGateway: vi.fn(),
  logCaughtError: vi.fn(),
}));

vi.mock("../../gateway/call.js", () => ({ callGateway }));
vi.mock("../../logger.js", () => ({ logCaughtError }));
vi.mock("../../channels/plugins/index.js", () => ({
  normalizeChannelId: (value: string) => value,
  getChannelPlugin: () => ({ meta: { preferSessionLookupForAnnounceTarget: true } }),
}));
vi.mock("./sessions-send-helpers.js", () => ({
  resolveAnnounceTargetFromKey: (key: string) =>
    key === "agent:main:discord:channel:123" ? { channel: "discord", to: "channel:123" } : null,
}));

import { resolveAnnounceTarget } from "./sessions-announce-target.js";

describe("resolveAnnounceTarget failure reporting", () => {
  beforeEach(() => {
    callGateway.mockReset();
    logCaughtError.mockReset();
  });

  it("regression: a failed sessions.list lookup is reported (warn) and the key-parsed fallback target is returned", async () => {
    const failure = new Error("gateway closed");
    callGateway.mockRejectedValue(failure);

    const target = await resolveAnnounceTarget({
      sessionKey: "agent:main:discord:channel:123",
      displayKey: "discord:channel:123",
    });

    expect(target).toEqual({ channel: "discord", to: "channel:123" });
    expect(logCaughtError).toHaveBeenCalledWith(
      "agents/tools",
      failure,
      "warn",
      "sessions.list lookup for announce target",
    );
  });
});
