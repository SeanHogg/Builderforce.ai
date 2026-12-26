import { describe, expect, it } from "vitest";
import { toFormUrlEncoded } from "./form-url-encoded.js";

describe("toFormUrlEncoded", () => {
  it("percent-encodes keys and values, spaces included", () => {
    expect(toFormUrlEncoded({ scope: "openid profile", "a&b": "c=d" })).toBe(
      "scope=openid%20profile&a%26b=c%3Dd",
    );
  });

  it("returns an empty body for no fields", () => {
    expect(toFormUrlEncoded({})).toBe("");
  });
});
