import { describe, expect, it } from "vitest";
import { worldPalette, worldThemeOf } from "./theme.js";

describe("worldThemeOf", () => {
  it("reads the mockup's dark (#161b22, lifted one step) and light world backgrounds", () => {
    expect(worldThemeOf("rgb(22, 27, 34)")).toBe("dark");
    expect(worldThemeOf("rgb(238, 241, 245)")).toBe("light");
    expect(worldThemeOf("#161b22")).toBe("dark");
    expect(worldThemeOf("#eef1f5")).toBe("light");
    expect(worldThemeOf("rgba(238, 241, 245, 1)")).toBe("light");
  });

  it("falls back to dark for anything it cannot read", () => {
    expect(worldThemeOf("")).toBe("dark");
    expect(worldThemeOf("oklch(0.9 0 0)")).toBe("dark");
  });

  it("regression: the world's lights take worldPalette's intensities for the theme it reads", () => {
    expect(worldPalette(worldThemeOf("rgb(22, 27, 34)")).sunIntensity).toBe(1.7);
    expect(worldPalette(worldThemeOf("rgb(238, 241, 245)")).sunIntensity).toBe(1.9);
  });
});
