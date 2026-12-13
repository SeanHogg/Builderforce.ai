import { describe, expect, it } from "vitest";
import { toolNamed } from "@seanhogg/builderforce-brain-embedded";

describe("toolNamed", () => {
  const defs = [{ name: "spawn_agent" }, { name: "memory_recall", wireName: "builderforce__memory_recall" }];

  it("finds a tool by its catalog name", () => {
    expect(toolNamed(defs, "spawn_agent")).toBe(defs[0]);
  });

  it("regression: finds a tool the model called by its provider (wire) name", () => {
    expect(toolNamed(defs, "builderforce__memory_recall")).toBe(defs[1]);
  });

  it("answers undefined for a name nothing declares", () => {
    expect(toolNamed(defs, "nope")).toBeUndefined();
  });
});
