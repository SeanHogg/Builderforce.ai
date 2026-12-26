import { describe, expect, it } from "vitest";
import { readAccessToken } from "./token.js";

describe("readAccessToken", () => {
  it("reads every token response shape", () => {
    expect(readAccessToken("raw")).toBe("raw");
    expect(readAccessToken({ accessToken: "a", token: "t" })).toBe("a");
    expect(readAccessToken({ token: "t" })).toBe("t");
  });

  it("is null when there is no token text", () => {
    for (const value of [null, undefined, 1, {}, { accessToken: 5 }]) {
      expect(readAccessToken(value)).toBeNull();
    }
  });
});
