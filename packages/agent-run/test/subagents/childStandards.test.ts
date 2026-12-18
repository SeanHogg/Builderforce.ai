/** A sub-agent's engineering-standards block is decided by its role at THE child seam, `prepareChildStart` (D8 §2.2). */
import { describe, expect, it } from "vitest";
import { STANDARDS_SECTION_HEADING } from "@builderforce/agent-tools";
import { prepareChildStart, type SpawnChildRequest } from "../../src/index.js";

const REQUEST: SpawnChildRequest = {
  parentRunId: "parent-42", entryPoint: "vscode", depth: 1,
  owner: "Ada", task: "Change the handler",
};

describe("prepareChildStart standards", () => {
  it.each(["code", "review"])("regression: a %s child's standing instructions carry the standards block", (role) => {
    const { systemPrompt } = prepareChildStart({ ...REQUEST, role, basePrompt: "BASE" });
    expect(systemPrompt).toContain(STANDARDS_SECTION_HEADING);
    expect(systemPrompt.indexOf(STANDARDS_SECTION_HEADING)).toBeLessThan(systemPrompt.indexOf("BASE"));
  });

  it.each(["explore", "verify"])("regression: a %s child's standing instructions carry no standards block", (role) => {
    expect(prepareChildStart({ ...REQUEST, role }).systemPrompt).not.toContain(STANDARDS_SECTION_HEADING);
  });

  it("regression: a code child renders its owner repository's .builderforce/standards.md instead of the registry, once", () => {
    const { systemPrompt } = prepareChildStart({ ...REQUEST, role: "code", standardsOverride: "Use the house style." });
    expect(systemPrompt.split("Use the house style.").length - 1).toBe(1);
    expect(systemPrompt).not.toContain(STANDARDS_SECTION_HEADING);
  });

  it("regression: the start names the standards block on its own for a code / review child only (a host keeping its own standing adds just it)", () => {
    const code = prepareChildStart({ ...REQUEST, role: "code" });
    expect(code.standards).toContain(STANDARDS_SECTION_HEADING);
    expect(code.systemPrompt).toContain(code.standards!);
    expect(prepareChildStart({ ...REQUEST, role: "explore" })).not.toHaveProperty("standards");
    // No role is `code` (`delegationRole`), so a role-less start, a canvas clone's included, names the same block a code child's does.
    expect(prepareChildStart(REQUEST).standards).toBe(code.standards);
  });

  it("regression: an explore child gets no standards even when its owner's repository commits some", () => {
    expect(prepareChildStart({ ...REQUEST, role: "explore", standardsOverride: "Use the house style." }).systemPrompt).not.toContain("Use the house style.");
  });
});
