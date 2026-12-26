import { describe, expect, it } from "vitest";
import { resolveOnboardingAccountId } from "./helpers.js";

describe("resolveOnboardingAccountId", () => {
  it("normalizes a requested account", () => {
    expect(resolveOnboardingAccountId({ accountId: " Work ", defaultAccountId: "home" })).toBe(
      "work",
    );
  });

  it("uses the channel default when none is requested", () => {
    expect(resolveOnboardingAccountId({ defaultAccountId: "home" })).toBe("home");
    expect(resolveOnboardingAccountId({ accountId: "", defaultAccountId: "home" })).toBe("home");
  });

  it("a blank request still means the `default` account, not the channel default", () => {
    expect(resolveOnboardingAccountId({ accountId: "  ", defaultAccountId: "home" })).toBe(
      "default",
    );
  });
});
