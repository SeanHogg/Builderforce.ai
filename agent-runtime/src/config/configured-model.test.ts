import { describe, expect, it } from "vitest";
import { hasConfiguredModelOrAuth } from "./configured-model.js";

describe("hasConfiguredModelOrAuth", () => {
  it("accepts a default model or a non-empty model catalog", () => {
    expect(
      hasConfiguredModelOrAuth({ agents: { defaults: { model: { primary: "openai/gpt" } } } }),
    ).toBe(true);
    expect(hasConfiguredModelOrAuth({ models: { providers: {} } })).toBe(true);
  });

  it("rejects missing, blank and empty settings", () => {
    expect(hasConfiguredModelOrAuth({})).toBe(false);
    expect(hasConfiguredModelOrAuth({ agents: { defaults: { model: { primary: "  " } } } })).toBe(
      false,
    );
    expect(hasConfiguredModelOrAuth({ models: {} })).toBe(false);
  });
});
