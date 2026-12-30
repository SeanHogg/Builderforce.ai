import { beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_DIR,
  createRunner,
  ENV_KEY,
  envQuestion,
  h,
  keyQuestion,
  resetAuthChoiceHarness,
} from "./auth-choice.apply.test-harness.js";

const { applyAuthChoiceMiniMax } = await import("./auth-choice.apply.minimax.js");

const run = createRunner(applyAuthChoiceMiniMax);

beforeEach(resetAuthChoiceHarness);

const GLOBAL_PROMPT = "Enter MiniMax API key";
const CN_PROMPT = "Enter MiniMax China API key";

describe.each([
  ["minimax-cloud", "minimax", GLOBAL_PROMPT, "minimax/MiniMax-M3"],
  ["minimax-api", "minimax", GLOBAL_PROMPT, "minimax/MiniMax-M3"],
  ["minimax-api-lightning", "minimax", GLOBAL_PROMPT, "minimax/MiniMax-M2.7-highspeed"],
  ["minimax-api-key-cn", "minimax-cn", CN_PROMPT, "minimax-cn/MiniMax-M3"],
] as const)("applyAuthChoiceMiniMax %s", (authChoice, provider, prompt, model) => {
  const stored = (key: string) => ["setMinimaxApiKey", key, AGENT_DIR, `${provider}:default`];

  it("stores an accepted environment key and sets the default without a note", async () => {
    h.envKeys.set("minimax", ENV_KEY);
    const result = await run(authChoice, { acceptEnv: true });
    expect(h.events).toEqual([envQuestion("MINIMAX_API_KEY"), stored(ENV_KEY)]);
    expect(result?.config.auth?.profiles).toEqual({
      [`${provider}:default`]: { provider, mode: "api_key" },
    });
    expect(result?.config.agents?.defaults?.model).toMatchObject({ primary: model });
  });

  it("prompts when the environment key is declined, and returns an agent override", async () => {
    h.envKeys.set("minimax", ENV_KEY);
    const result = await run(authChoice, { answers: ["typed-key"], setDefaultModel: false });
    expect(h.events).toEqual([
      envQuestion("MINIMAX_API_KEY"),
      keyQuestion(prompt),
      stored("typed-key"),
    ]);
    expect(result?.agentModelOverride).toBe(model);
  });

  it('regression: an undefined answer is not stored as "undefined"', async () => {
    await run(authChoice);
    expect(h.events).toEqual([keyQuestion(prompt), stored("")]);
  });
});

describe("applyAuthChoiceMiniMax without a key", () => {
  it("configures the local model and asks nothing", async () => {
    const result = await run("minimax");
    expect(h.events).toEqual([]);
    expect(result?.config.auth).toBeUndefined();
    expect(result?.config.agents?.defaults?.model).toMatchObject({
      primary: "lmstudio/minimax-m2.1-gs32",
    });
  });

  it("returns null for other choices", async () => {
    expect(await run("apiKey")).toBeNull();
  });
});
