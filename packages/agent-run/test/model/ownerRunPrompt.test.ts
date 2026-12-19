/** An owner run's system prompt: the engineering standards when it can change code, under the tenant model's directives (D8 §2.2). */
import { describe, expect, it } from "vitest";
import { renderStandardsSection, STANDARDS_SECTION_HEADING, standardsSection, type PolicyGate } from "@builderforce/agent-tools";
import { CODE_CHANGE_TOOLS, canChangeCode, ownerRunChangesCode, ownerRunSystemPrompt, withModelDirectives } from "../../src/index.js";

const WRITERS = { toolNames: ["read_file", "write_file", "edit_file"] };
const READS = { toolNames: ["read_file", "search_code", "run_command"] };
const NO_MUTATION: PolicyGate = { id: "read-only", sideEffect: "mutate", effect: "block" };

describe("ownerRunSystemPrompt", () => {
  it("regression: a code-capable owner run carries the standards after its prompt, directives first", () => {
    expect(ownerRunSystemPrompt("You are the coder.", "Answer in French.", WRITERS)).toBe(
      `Answer in French.\n\nYou are the coder.\n\n${renderStandardsSection()}`,
    );
  });

  it("regression: a run that cannot change code is exactly withModelDirectives", () => {
    expect(ownerRunSystemPrompt("You are the coder.", "Answer in French.", READS)).toBe(withModelDirectives("You are the coder.", "Answer in French."));
    expect(ownerRunSystemPrompt("You are the coder.", undefined, READS)).toBe("You are the coder.");
  });

  it("regression: an owner whose writers the gates withhold gets no block", () => {
    expect(ownerRunSystemPrompt("P", undefined, { ...WRITERS, gates: [NO_MUTATION] })).toBe("P");
  });

  it("regression: no catalog (a sub-agent, whose block was decided by role) gets no block", () => {
    expect(ownerRunSystemPrompt("P", undefined, undefined)).toBe("P");
  });

  it("carries the block alone, with no leading blank line, under an empty prompt", () => {
    expect(ownerRunSystemPrompt("", null, WRITERS)).toBe(renderStandardsSection());
  });

  it("regression: the repository's .builderforce/standards.md replaces the registry's text, once", () => {
    const out = ownerRunSystemPrompt("P", undefined, WRITERS, "Use the house style.");
    expect(out).toBe(`P\n\n${standardsSection("Use the house style.")}`);
    expect(out).toContain("Use the house style.");
    expect(out).not.toContain(STANDARDS_SECTION_HEADING);
  });

  it("regression: a blank override reads as none, and a run that cannot change code ignores the override", () => {
    expect(ownerRunSystemPrompt("P", undefined, WRITERS, "  ")).toBe(`P\n\n${renderStandardsSection()}`);
    expect(ownerRunSystemPrompt("P", undefined, READS, "Use the house style.")).toBe("P");
  });
});

describe("ownerRunChangesCode", () => {
  it("reads the catalog after the gates: a path-scoped block keeps the writer, an unscoped one withholds it", () => {
    expect(ownerRunChangesCode(WRITERS)).toBe(true);
    expect(ownerRunChangesCode({ ...WRITERS, gates: [{ id: "g", tool: "write_file", effect: "block", paths: ["secrets/**"] }] })).toBe(true);
    expect(ownerRunChangesCode({ toolNames: ["write_file"], gates: [{ id: "g", tool: "write_file", effect: "block" }] })).toBe(false);
    expect(ownerRunChangesCode(READS)).toBe(false);
  });
});

describe("canChangeCode", () => {
  it("is true when the catalog holds any code-change tool", () => {
    expect(canChangeCode(["read_file", CODE_CHANGE_TOOLS[0]!])).toBe(true);
    expect(canChangeCode(["canvas_write_build_file"])).toBe(true);
  });

  it("is false for a catalog with no code-change tool", () => {
    expect(canChangeCode(["read_file", "search_code", "run_command"])).toBe(false);
    expect(canChangeCode([])).toBe(false);
  });
});
