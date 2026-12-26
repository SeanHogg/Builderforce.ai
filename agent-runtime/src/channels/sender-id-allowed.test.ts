import { describe, expect, it } from "vitest";
import { normalizeAllowFrom as normalizeLineAllowFrom } from "../line/bot-access.js";
import { normalizeAllowFrom as normalizeTelegramAllowFrom } from "../telegram/bot-access.js";
import { isSenderIdAllowed } from "./sender-id-allowed.js";

describe("isSenderIdAllowed", () => {
  it("regression: an empty allowlist blocks on LINE and allows on Telegram", () => {
    expect(
      isSenderIdAllowed({ allow: normalizeLineAllowFrom([]), senderId: "U1", allowWhenEmpty: false }),
    ).toBe(false);
    expect(
      isSenderIdAllowed({
        allow: normalizeTelegramAllowFrom([]),
        senderId: "1",
        allowWhenEmpty: true,
      }),
    ).toBe(true);
  });

  it("applies wildcard, exact match and missing sender the same way under both policies", () => {
    for (const allowWhenEmpty of [true, false]) {
      const wildcard = { entries: [], hasWildcard: true, hasEntries: true };
      const listed = { entries: ["U1"], hasWildcard: false, hasEntries: true };

      expect(isSenderIdAllowed({ allow: wildcard, allowWhenEmpty })).toBe(true);
      expect(isSenderIdAllowed({ allow: listed, senderId: "U1", allowWhenEmpty })).toBe(true);
      expect(isSenderIdAllowed({ allow: listed, senderId: "u1", allowWhenEmpty })).toBe(false);
      expect(isSenderIdAllowed({ allow: listed, senderId: "", allowWhenEmpty })).toBe(false);
      expect(isSenderIdAllowed({ allow: listed, allowWhenEmpty })).toBe(false);
    }
  });

  it("regression: invalid-only Telegram entries block instead of counting as empty", () => {
    expect(
      isSenderIdAllowed({
        allow: normalizeTelegramAllowFrom(["@someone"]),
        senderId: "1",
        allowWhenEmpty: true,
      }),
    ).toBe(false);
  });
});
