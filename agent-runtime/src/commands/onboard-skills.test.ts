import { expect, it, vi } from "vitest";
import type { WizardPrompter } from "../wizard/prompts.js";
import { createExitThrowingRuntime, createWizardPrompter } from "./test-wizard-helpers.js";

vi.mock("../agents/skills-install.js", () => ({ installSkill: vi.fn() }));
vi.mock("../agents/skills-status.js", () => ({
  buildWorkspaceSkillStatus: () => ({
    skills: [
      {
        name: "weather",
        skillKey: "weather",
        primaryEnv: "WEATHER_API_KEY",
        eligible: false,
        disabled: false,
        blockedByAllowlist: false,
        missing: { bins: [], anyBins: [], env: ["WEATHER_API_KEY"], config: [], os: [] },
        install: [],
      },
    ],
  }),
}));
vi.mock("./onboard-helpers.js", () => ({
  detectBinary: vi.fn(async () => false),
  resolveNodeManagerOptions: vi.fn(() => []),
}));

const { setupSkills } = await import("./onboard-skills.js");

const setupWith = async (answer: string | undefined) =>
  await setupSkills(
    {},
    "/workspace",
    createExitThrowingRuntime(),
    createWizardPrompter({
      confirm: async () => true,
      text: (async () => answer) as unknown as WizardPrompter["text"],
    }),
  );

it("saves the typed skill key", async () => {
  const config = await setupWith("typed-key");
  expect(config.skills?.entries?.weather).toEqual({ apiKey: "typed-key" });
});

it('regression: an undefined answer is not saved as "undefined"', async () => {
  const config = await setupWith(undefined);
  expect(config.skills?.entries?.weather).toEqual({ apiKey: "" });
});
