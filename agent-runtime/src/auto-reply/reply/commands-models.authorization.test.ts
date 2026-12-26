import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import { normalizeCommandBody } from "../commands-registry.js";
import type { HandleCommandsParams } from "./commands-types.js";

const loadModelCatalog = vi.hoisted(() =>
  vi.fn(async () => [{ provider: "anthropic", id: "claude-opus-4-5", name: "Claude Opus" }]),
);

vi.mock("../../agents/model-catalog.js", () => ({ loadModelCatalog }));

const { handleModelsCommand, resolveModelsCommandReply } = await import("./commands-models.js");

const cfg = {
  commands: { text: true },
  agents: { defaults: { model: { primary: "anthropic/claude-opus-4-5" } } },
} as unknown as BuilderForceAgentsConfig;

/** `text` goes through the normalization that builds a real command context. */
function paramsFor(text: string, authorized: boolean): HandleCommandsParams {
  return {
    cfg,
    ctx: { Surface: "discord" },
    command: {
      commandBodyNormalized: normalizeCommandBody(text, { botUsername: "bot" }),
      isAuthorizedSender: authorized,
      senderId: "sender-1",
    },
    provider: "anthropic",
    model: "claude-opus-4-5",
  } as unknown as HandleCommandsParams;
}

describe("/models authorization", () => {
  beforeEach(() => {
    loadModelCatalog.mockClear();
  });

  it.each(["/models", "/models anthropic", "/models@bot", "/models: anthropic"])(
    "regression: %s from an unauthorized sender gets no reply",
    async (text) => {
      await expect(handleModelsCommand(paramsFor(text, false), true)).resolves.toStrictEqual({
        shouldContinue: false,
      });
      expect(loadModelCatalog).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["/models", "Providers:"],
    ["/models@bot", "Providers:"],
    ["/models:", "Providers:"],
    ["/models anthropic", "Models (anthropic)"],
    ["/models: anthropic", "Models (anthropic)"],
    ["/models@bot anthropic", "Models (anthropic)"],
  ])("%s from an authorized sender is answered", async (text, expected) => {
    const result = await handleModelsCommand(paramsFor(text, true), true);
    expect(result?.shouldContinue).toBe(false);
    expect(result?.reply?.text).toContain(expected);
  });

  it("regression: /modelsxyz is not the command, for any sender", async () => {
    for (const authorized of [true, false]) {
      await expect(
        handleModelsCommand(paramsFor("/modelsxyz", authorized), true),
      ).resolves.toBeNull();
    }
    expect(loadModelCatalog).not.toHaveBeenCalled();
  });

  it("leaves the reply builder ungated for /model list, which checks the sender itself", async () => {
    const reply = await resolveModelsCommandReply({ cfg, commandBodyNormalized: "/models" });
    expect(reply?.text).toContain("Providers:");
  });
});
