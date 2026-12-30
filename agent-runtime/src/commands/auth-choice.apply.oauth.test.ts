import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRunner, h, resetAuthChoiceHarness } from "./auth-choice.apply.test-harness.js";

const loginChutes = vi.hoisted(() => vi.fn());
vi.mock("./chutes-oauth.js", () => ({ loginChutes }));

const { applyAuthChoiceOAuth } = await import("./auth-choice.apply.oauth.js");
const run = createRunner(applyAuthChoiceOAuth);

beforeEach(() => {
  resetAuthChoiceHarness();
  loginChutes.mockReset();
  loginChutes.mockResolvedValue({ access: "a", refresh: "r", expires: 1, email: "me" });
  vi.stubEnv("CHUTES_CLIENT_ID", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const usedClientId = () => loginChutes.mock.calls[0]?.[0]?.app?.clientId;

it("signs in with the typed client id", async () => {
  const result = await run("chutes", { answers: [" cid_typed "] });
  expect(usedClientId()).toBe("cid_typed");
  expect(result?.config.auth?.profiles).toEqual({
    "chutes:me": { provider: "chutes", mode: "oauth" },
  });
});

it('regression: an undefined answer is not used as the client id "undefined"', async () => {
  await run("chutes");
  expect(h.events[0]).toEqual(["text", "Enter Chutes OAuth client id", "Required"]);
  expect(usedClientId()).toBe("");
});
