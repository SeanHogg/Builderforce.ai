import { describe, expect, it } from "vitest";
import { isAllowedByGroupPolicy } from "./allowlist-match.js";

describe("isAllowedByGroupPolicy", () => {
  it("ignores the list for disabled and open", () => {
    expect(
      isAllowedByGroupPolicy({ groupPolicy: "disabled", allowFrom: ["*"], senderId: "a" }),
    ).toBe(false);
    expect(isAllowedByGroupPolicy({ groupPolicy: "open", allowFrom: [], senderId: "a" })).toBe(
      true,
    );
  });

  it("requires a wildcard, id or name match for allowlist", () => {
    const check = (allowFrom: Array<string | number>, senderName?: string) =>
      isAllowedByGroupPolicy({ groupPolicy: "allowlist", allowFrom, senderId: "OC_1", senderName });
    expect(check([])).toBe(false);
    expect(check(["other"])).toBe(false);
    expect(check(["*"])).toBe(true);
    expect(check([" oc_1 "])).toBe(true);
    expect(check(["bob"], "Bob")).toBe(true);
  });
});
