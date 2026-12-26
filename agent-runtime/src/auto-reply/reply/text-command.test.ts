import { describe, expect, it, vi } from "vitest";
import type { HandleCommandsParams } from "./commands-types.js";
import { defineTextCommand } from "./text-command.js";

function paramsFor(
  body: string,
  options: { authorized?: boolean; hasStatusDirective?: boolean } = {},
): HandleCommandsParams {
  return {
    command: {
      commandBodyNormalized: body,
      isAuthorizedSender: options.authorized ?? true,
      senderId: "sender-1",
    },
    directives: { hasStatusDirective: options.hasStatusDirective ?? false },
  } as unknown as HandleCommandsParams;
}

describe("defineTextCommand", () => {
  it("replies to an exact match and ignores other messages", async () => {
    const reply = vi.fn(async () => ({ text: "help" }));
    const handler = defineTextCommand({ name: "/help", reply });

    await expect(handler(paramsFor("/help"), true)).resolves.toEqual({
      shouldContinue: false,
      reply: { text: "help" },
    });
    await expect(handler(paramsFor("/help me"), true)).resolves.toBeNull();
    await expect(handler(paramsFor("/helpful"), true)).resolves.toBeNull();
    await expect(handler(paramsFor("/help"), false)).resolves.toBeNull();
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it("accepts arguments and aliases when the command declares them", async () => {
    const handler = defineTextCommand({
      name: "/export-session",
      aliases: ["/export"],
      acceptsArgs: true,
      reply: async () => ({ text: "exported" }),
    });

    for (const body of ["/export-session", "/export-session out.html", "/export", "/export x"]) {
      await expect(handler(paramsFor(body), true)).resolves.toMatchObject({
        reply: { text: "exported" },
      });
    }
    await expect(handler(paramsFor("/exports"), true)).resolves.toBeNull();
  });

  it("answers an inline request when the command declares one", async () => {
    const handler = defineTextCommand({
      name: "/status",
      requested: (params) => params.directives.hasStatusDirective,
      reply: async () => ({ text: "status" }),
    });

    await expect(
      handler(paramsFor("hello", { hasStatusDirective: true }), true),
    ).resolves.toMatchObject({ reply: { text: "status" } });
    await expect(handler(paramsFor("hello"), true)).resolves.toBeNull();
  });

  it("regression: an unauthorized sender gets no reply and the message stops there", async () => {
    const reply = vi.fn(async () => ({ text: "secret" }));
    const handler = defineTextCommand({ name: "/context", acceptsArgs: true, reply });

    await expect(handler(paramsFor("/context list", { authorized: false }), true)).resolves.toEqual(
      { shouldContinue: false },
    );
    expect(reply).not.toHaveBeenCalled();
  });
});
