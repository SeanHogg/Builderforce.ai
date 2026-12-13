import { describe, expect, it } from "vitest";
import { BUILDERFORCE_AGENT_ID } from "../agents/localAgentTypes";
import { agentRosterNote as localAgentRosterNote } from "@seanhogg/builderforce-brain-embedded";

describe("localAgentRosterNote", () => {
  it("names only the available local agents, never the BuilderForce runtime itself", () => {
    const note = localAgentRosterNote([
      { id: "codex", label: "Codex", available: true },
      { id: "gemini", label: "Gemini CLI", available: false, detail: "not signed in" },
      { id: BUILDERFORCE_AGENT_ID, label: "BuilderForce", available: true },
    ]);
    expect(note).toContain("codex (Codex)");
    expect(note).not.toContain("gemini");
    expect(note).not.toContain("BuilderForce)");
  });

  it("is empty when no local agent is available", () => {
    expect(localAgentRosterNote([])).toBe("");
    expect(localAgentRosterNote([{ id: "codex", label: "Codex", available: false }])).toBe("");
  });
});
