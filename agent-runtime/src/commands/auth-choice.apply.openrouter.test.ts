import { beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_DIR,
  createRunner,
  defaultNote,
  ENV_KEY,
  envQuestion,
  h,
  keyQuestion,
  resetAuthChoiceHarness,
} from "./auth-choice.apply.test-harness.js";

const { applyAuthChoiceOpenRouter } = await import("./auth-choice.apply.openrouter.js");
const { OPENROUTER_DEFAULT_MODEL_REF: model } = await import("./onboard-auth.js");

const run = createRunner(applyAuthChoiceOpenRouter);

beforeEach(resetAuthChoiceHarness);

describe("applyAuthChoiceOpenRouter", () => {
  it.each(["api_key", "oauth", "token"])(
    "keeps a stored %s profile with its own mode and asks nothing",
    async (type) => {
      h.envKeys.set("openrouter", ENV_KEY);
      h.storedProfiles = { "openrouter:work": { type, provider: "openrouter" } };
      const result = await run("openrouter-api-key", {
        opts: { tokenProvider: "openrouter", token: "ignored" },
      });
      expect(h.events).toEqual([defaultNote(model)]);
      expect(result?.config.auth?.profiles).toEqual({
        "openrouter:work": { provider: "openrouter", mode: type },
      });
    },
  );

  it("does not offer the environment key after --token was stored", async () => {
    h.envKeys.set("openrouter", ENV_KEY);
    await run("openrouter-api-key", { opts: { tokenProvider: "openrouter", token: "token-key" } });
    expect(h.events).toEqual([["setOpenrouterApiKey", "token-key", AGENT_DIR], defaultNote(model)]);
  });

  it("prompts when the environment key is declined", async () => {
    h.envKeys.set("openrouter", ENV_KEY);
    const result = await run("openrouter-api-key", { answers: ["typed-key"] });
    expect(h.events).toEqual([
      envQuestion("OPENROUTER_API_KEY"),
      keyQuestion("Enter OpenRouter API key"),
      ["setOpenrouterApiKey", "typed-key", AGENT_DIR],
      defaultNote(model),
    ]);
    expect(result?.config.auth?.profiles).toEqual({
      "openrouter:default": { provider: "openrouter", mode: "api_key" },
    });
  });
});
