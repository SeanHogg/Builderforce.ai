import { describe, expect, it } from "vitest";
import { platformUrl } from "./platformUrl";

describe("platformUrl", () => {
  it("regression: a legitimate path stays on an origin-only base", () => {
    expect(platformUrl("https://api.builderforce.ai", "/api/x")).toBe("https://api.builderforce.ai/api/x");
  });

  it("regression: a legitimate path stays on a base with a path prefix", () => {
    const url = new URL(platformUrl("https://api.builderforce.ai/gateway", "/api/x?a=1"));
    expect(url.origin).toBe("https://api.builderforce.ai");
    expect(url.pathname).toBe("/gateway/api/x");
    expect(url.search).toBe("?a=1");
  });

  it("regression: dot segments cannot climb out of the base path prefix", () => {
    expect(() => platformUrl("https://builderforce.ai/gateway", "/api/x/../../../x")).toThrow("Refused platform path");
  });

  it("regression: paths that would move the host are refused with an origin-only base", () => {
    for (const path of ["@evil.example/x", ".evil.example/x", "//evil.example/x", "https://evil/x"]) {
      expect(() => platformUrl("https://api.builderforce.ai", path)).toThrow("Refused platform path");
    }
  });
});
