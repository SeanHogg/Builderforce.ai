import type { WebhookEvent } from "@line/bot-sdk";
import { describe, expect, it, vi } from "vitest";

const logVerbose = vi.hoisted(() => vi.fn());

vi.mock("../globals.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../globals.js")>()),
  logVerbose,
}));

const { handleLineWebhookEvents } = await import("./bot-handlers.js");

describe("LINE join and leave events", () => {
  it("regression: logs which group or room the bot joined or left", async () => {
    const events = [
      { type: "join", source: { type: "group", groupId: "G1" } },
      { type: "leave", source: { type: "room", roomId: "R1" } },
    ] as unknown as WebhookEvent[];

    await handleLineWebhookEvents(
      events,
      { runtime: {} } as unknown as Parameters<typeof handleLineWebhookEvents>[1],
    );

    expect(logVerbose.mock.calls).toEqual([
      ["line: bot joined group G1"],
      ["line: bot left room R1"],
    ]);
  });
});
