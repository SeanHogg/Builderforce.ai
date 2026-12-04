import { describe, expect, it } from "vitest";
import { combineGrounding, GROUNDING_BUDGET } from "./combineGrounding";

describe("combineGrounding", () => {
  it("regression: a single unnamed section passes through untouched (single-repo grounding is unchanged)", () => {
    const g = "x".repeat(GROUNDING_BUDGET);
    expect(combineGrounding([{ rel: "", grounding: g }])).toBe(g);
  });

  it("returns '' when nothing was scanned", () => {
    expect(combineGrounding([])).toBe("");
    expect(combineGrounding([{ rel: "a", grounding: "" }])).toBe("");
  });

  it("puts the open folder first, then each repository under its heading", () => {
    const out = combineGrounding([
      { rel: "", grounding: "root map" },
      { rel: "api", grounding: "api map" },
    ]);
    expect(out).toBe("root map\n\n## Repository api\napi map");
  });

  it("splits the budget equally so a later repository is not starved", () => {
    const out = combineGrounding([
      { rel: "", grounding: "a".repeat(20_000) },
      { rel: "b", grounding: "b".repeat(20_000) },
    ]);
    expect(out.length).toBeLessThanOrEqual(GROUNDING_BUDGET);
    expect(out).toContain("## Repository b");
    expect(out.split("b").length).toBeGreaterThan(3_000);
  });

  it("truncates the whole to the budget", () => {
    const parts = Array.from({ length: 3 }, (_, i) => ({ rel: `r${i}`, grounding: "z".repeat(10_000) }));
    expect(combineGrounding(parts).length).toBeLessThanOrEqual(GROUNDING_BUDGET);
    expect(combineGrounding(parts, 100).length).toBeLessThanOrEqual(100);
  });
});
