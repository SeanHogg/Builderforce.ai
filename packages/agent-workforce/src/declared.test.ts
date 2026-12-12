import { describe, expect, it } from "vitest";
import { declaredAgentIds, manifestSourceDeclaresAgents } from "./declared.js";

describe("manifest source declares agents", () => {
  it("reads agents from the manifest text", () => {
    const source = JSON.stringify({ agents: { writer: { role: "writer" }, junk: 3 } });
    expect(manifestSourceDeclaresAgents(source)).toBe(true);
    expect(declaredAgentIds(source)).toEqual(["writer"]);
  });

  it("an unreadable, absent or agent-less manifest declares none", () => {
    for (const source of [undefined, null, "", "{not json", "[]", "{}", JSON.stringify({ agents: [] })]) {
      expect(manifestSourceDeclaresAgents(source)).toBe(false);
      expect(declaredAgentIds(source)).toEqual([]);
    }
  });

  it("regression: the web and VS Code read the same declaration (one function, not two)", () => {
    const source = JSON.stringify({ agents: { a: { role: "r" } } });
    expect(declaredAgentIds(source).length > 0).toBe(manifestSourceDeclaresAgents(source));
  });
});
