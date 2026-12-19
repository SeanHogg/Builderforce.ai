/**
 * The opening's rules and standards text are the host's alone: a panel-posted copy never survives. Its workspace map is
 * different: the panel's stays the fallback while the host's scan is late, and the host's replaces it when there is one.
 */
import { describe, expect, it } from "vitest";
import { runOpeningFields } from "./runOpeningFields";

const base = { defs: [], gates: [], grounding: undefined } as const;
const panel = {
  systemPrompt: "sys",
  opening: { rules: "PANEL RULES", standardsOverride: "PANEL STANDARDS", grounding: "PANEL MAP", persona: "p" },
} as never;

describe("runOpeningFields - host-owned rules and standards", () => {
  it("regression: a panel-posted rules or standardsOverride is dropped when the host has none", () => {
    const out = runOpeningFields(panel, { ...base, directives: { rules: "", hooks: {} as never } });
    expect(out.opening).not.toHaveProperty("rules");
    expect(out.opening).not.toHaveProperty("standardsOverride");
    expect(out.opening).toHaveProperty("persona", "p");
  });

  it("regression: the panel's grounding stays the fallback when the host scan has not landed", () => {
    const out = runOpeningFields(panel, { ...base, directives: { rules: "", hooks: {} as never } });
    expect(out.opening).toHaveProperty("grounding", "PANEL MAP");
  });

  it("regression: the host's grounding replaces the panel's when the host has one", () => {
    const out = runOpeningFields(panel, { ...base, grounding: "HOST MAP", directives: { rules: "", hooks: {} as never } });
    expect(out.opening).toHaveProperty("grounding", "HOST MAP");
  });

  it("regression: the host's workspace standards text replaces the panel's", () => {
    const out = runOpeningFields(panel, { ...base, directives: { rules: "HOST RULES", hooks: {} as never, standardsOverride: "HOST STANDARDS" } });
    expect(out.opening).toHaveProperty("rules", "HOST RULES");
    expect(out.opening).toHaveProperty("standardsOverride", "HOST STANDARDS");
  });
});
