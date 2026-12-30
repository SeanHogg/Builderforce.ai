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
  type RecordedEvent,
} from "./auth-choice.apply.test-harness.js";

const { applyAuthChoiceXAI } = await import("./auth-choice.apply.xai.js");
const { XAI_DEFAULT_MODEL_REF: model } = await import("./onboard-auth.js");

const run = createRunner(applyAuthChoiceXAI);
const stored = (key: string): RecordedEvent => ["setXaiApiKey", key, AGENT_DIR];

beforeEach(resetAuthChoiceHarness);

describe("applyAuthChoiceXAI", () => {
  it("returns null for other choices", async () => {
    expect(await run("apiKey")).toBeNull();
    expect(h.events).toEqual([]);
  });

  it("stores its own key option without offering the environment key", async () => {
    h.envKeys.set("xai", ENV_KEY);
    const result = await run("xai-api-key", { opts: { xaiApiKey: " opts-key " } });
    expect(h.events).toEqual([stored("opts-key"), defaultNote(model)]);
    expect(result?.config.auth?.profiles).toEqual({
      "xai:default": { provider: "xai", mode: "api_key" },
    });
  });

  it("ignores the shared --token", async () => {
    await run("xai-api-key", {
      opts: { tokenProvider: "xai", token: "ignored" },
      answers: ["typed-key"],
    });
    expect(h.events).toEqual([
      keyQuestion("Enter xAI API key"),
      stored("typed-key"),
      defaultNote(model),
    ]);
  });

  it("stores an accepted environment key", async () => {
    h.envKeys.set("xai", ENV_KEY);
    await run("xai-api-key", { acceptEnv: true });
    expect(h.events).toEqual([envQuestion("XAI_API_KEY"), stored(ENV_KEY), defaultNote(model)]);
  });

  it('regression: an undefined answer is not stored as "undefined"', async () => {
    h.envKeys.set("xai", ENV_KEY);
    await run("xai-api-key");
    expect(h.events).toEqual([
      envQuestion("XAI_API_KEY"),
      keyQuestion("Enter xAI API key"),
      stored(""),
      defaultNote(model),
    ]);
  });
});
