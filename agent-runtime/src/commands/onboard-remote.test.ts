import { expect, it, vi } from "vitest";
import type { WizardPrompter } from "../wizard/prompts.js";
import { createWizardPrompter } from "./test-wizard-helpers.js";

vi.mock("./onboard-helpers.js", () => ({ detectBinary: vi.fn(async () => false) }));

const { promptRemoteGatewayConfig } = await import("./onboard-remote.js");

const promptWith = async (...answers: string[]) =>
  await promptRemoteGatewayConfig(
    { gateway: { remote: { url: "ws://old.example", token: "old-token" } } },
    createWizardPrompter(
      { text: (async () => answers.shift()) as unknown as WizardPrompter["text"] },
      { defaultSelect: "token" },
    ),
  );

it("saves the typed URL and token", async () => {
  const config = await promptWith(" wss://gateway.example ", " new-token ");
  expect(config.gateway?.remote).toEqual({ url: "wss://gateway.example", token: "new-token" });
});

it('regression: undefined answers are not saved as "undefined"', async () => {
  const config = await promptWith();
  expect(config.gateway?.remote).toEqual({ url: "ws://127.0.0.1:18789", token: undefined });
});
