import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string) => message },
  window: { showErrorMessage: vi.fn() },
  env: { openExternal: vi.fn() },
  Uri: { parse: (value: string) => value },
}));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://example.test" }));

import { isTokenLimitError } from "./tokenLimitNotice";

describe("isTokenLimitError", () => {
  it("regression: every 402 plan-limit code (incl. daily_token_limit_reached and seat_spend_cap_reached) is a limit notice", () => {
    for (const code of [
      "ai_credits_exhausted", "container_minutes_exhausted", "storage_cap_reached", "byo_fee_unfunded",
      "api_balance_exhausted", "api_key_budget_exceeded", "plan_feature_unavailable", "auto_window_exhausted",
      "daily_token_limit_reached", "seat_spend_cap_reached",
    ]) {
      expect(isTokenLimitError({ code }), code).toBe(true);
    }
  });

  it("regression: a bare 402 or 429 (true rate limiting) and the retired 429 codes are not a coded limit notice", () => {
    expect(isTokenLimitError({})).toBe(false);
    expect(isTokenLimitError({ code: "plan_token_limit_exceeded" })).toBe(false);
    expect(isTokenLimitError(undefined)).toBe(false);
  });
});
