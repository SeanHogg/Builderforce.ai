import { describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import { resolveOutboundSessionRoute } from "./outbound-session.js";

const route = (channel: "zalo" | "zalouser", target: string) =>
  resolveOutboundSessionRoute({
    cfg: {} as BuilderForceAgentsConfig,
    channel,
    agentId: "main",
    target,
  });

describe("regression: Zalo outbound routes", () => {
  it("strips only the alias prefix of its own channel", async () => {
    expect(await route("zalo", "zl:123")).toMatchObject({ from: "zalo:123", to: "zalo:123" });
    expect(await route("zalouser", "zlu:123")).toMatchObject({
      from: "zalouser:123",
      to: "zalouser:123",
    });
    expect((await route("zalo", "zlu:123"))?.to).not.toBe("zalo:123");
  });

  it("routes group targets as groups on both channels", async () => {
    for (const channel of ["zalo", "zalouser"] as const) {
      expect(await route(channel, "group:g1")).toMatchObject({
        chatType: "group",
        peer: { kind: "group", id: "g1" },
        from: `${channel}:group:g1`,
        to: `${channel}:g1`,
      });
    }
  });
});
