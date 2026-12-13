import { describe, expect, it } from "vitest";
import { runOpeningFields } from "./runOpeningFields";

const base = { defs: [], gates: [], grounding: undefined } as const;
const panel = { systemPrompt: "sys", opening: { agentFlow: "PANEL SAID THIS", persona: "p" } } as never;

describe("runOpeningFields - the host owns agentFlow", () => {
  it("regression: a panel-supplied opening.agentFlow is dropped when the host has no Agent Flow text", () => {
    const out = runOpeningFields(panel, { ...base, directives: undefined });
    expect(out.opening).not.toHaveProperty("agentFlow");
    expect(out.opening).toHaveProperty("persona", "p");
  });

  it("the host's Agent Flow text replaces the panel's", () => {
    const out = runOpeningFields(panel, { ...base, directives: { rules: "", hooks: {} as never, agentFlow: "HOST" } });
    expect(out.opening).toHaveProperty("agentFlow", "HOST");
  });
});
