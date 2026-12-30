import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createRunner,
  ENV_KEY,
  envQuestion,
  h,
  resetAuthChoiceHarness,
} from "./auth-choice.apply.test-harness.js";

const upsertSharedEnvVar = vi.hoisted(() => vi.fn(() => ({ path: "/state/.env" })));
vi.mock("../infra/env-file.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../infra/env-file.js")>()),
  upsertSharedEnvVar,
}));

const { applyAuthChoiceOpenAI } = await import("./auth-choice.apply.openai.js");
const run = createRunner(applyAuthChoiceOpenAI);

beforeEach(() => {
  resetAuthChoiceHarness();
  upsertSharedEnvVar.mockClear();
  // The handler assigns the variable itself; stubbing it first lets the teardown restore it.
  vi.stubEnv("OPENAI_API_KEY", "before");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("saves the typed key", async () => {
  await run("openai-api-key", { answers: [" typed-key "] });
  expect(upsertSharedEnvVar).toHaveBeenCalledWith({ key: "OPENAI_API_KEY", value: "typed-key" });
  expect(process.env.OPENAI_API_KEY).toBe("typed-key");
});

it('regression: an undefined answer is not saved as "undefined"', async () => {
  await run("openai-api-key");
  expect(h.events[0]).toEqual(["text", "Enter OpenAI API key", "Required"]);
  expect(upsertSharedEnvVar).toHaveBeenCalledWith({ key: "OPENAI_API_KEY", value: "" });
  expect(process.env.OPENAI_API_KEY).toBe("");
});

it("copies an accepted environment key and asks for no other", async () => {
  h.envKeys.set("openai", ENV_KEY);
  await run("openai-api-key", { acceptEnv: true });
  expect(h.events[0]).toEqual(envQuestion("OPENAI_API_KEY"));
  expect(h.events.some(([kind]) => kind === "text")).toBe(false);
  expect(upsertSharedEnvVar).toHaveBeenCalledWith({ key: "OPENAI_API_KEY", value: ENV_KEY });
  expect(process.env.OPENAI_API_KEY).toBe("before");
});

it("uses --token when the environment key is declined", async () => {
  h.envKeys.set("openai", ENV_KEY);
  await run("openai-api-key", { opts: { tokenProvider: "openai", token: " token-key " } });
  expect(h.events[0]).toEqual(envQuestion("OPENAI_API_KEY"));
  expect(h.events.some(([kind]) => kind === "text")).toBe(false);
  expect(upsertSharedEnvVar).toHaveBeenCalledWith({ key: "OPENAI_API_KEY", value: "token-key" });
});
