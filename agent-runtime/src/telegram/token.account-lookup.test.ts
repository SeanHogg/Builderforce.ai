import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { resolveTelegramToken } from "./token.js";

const cfg = (telegram: unknown) => ({ channels: { telegram } }) as BuilderForceAgentsConfig;

describe("resolveTelegramToken account lookup", () => {
  beforeEach(() => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("regression: the exact key wins over a key that only matches once normalized", () => {
    const config = cfg({
      accounts: { Work: { botToken: "mixed" }, work: { botToken: "exact" } },
    });
    expect(resolveTelegramToken(config, { accountId: "WORK" })).toEqual({
      token: "exact",
      source: "config",
    });
  });

  it("regression: an array of accounts never supplies a token", () => {
    const config = cfg({ accounts: [{ botToken: "first" }] });
    expect(resolveTelegramToken(config, { accountId: "0" })).toEqual({ token: "", source: "none" });
  });

  it("regression: an unknown account does not get another account's token", () => {
    const config = cfg({ accounts: { work: { botToken: "work-token" } } });
    expect(resolveTelegramToken(config, { accountId: "home" })).toEqual({
      token: "",
      source: "none",
    });
  });

  it("resolves without a config", () => {
    expect(resolveTelegramToken(undefined, { accountId: "work" })).toEqual({
      token: "",
      source: "none",
    });
  });
});
