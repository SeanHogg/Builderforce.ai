/** THE engineering standards registry (D8 §2.1) and the block every code-capable run reads (§2.2). */
import { describe, expect, it } from "vitest";
import { ENGINEERING_STANDARDS, STANDARD_SECTIONS, isReviewedStandard, standardRuleIds } from "./engineeringStandards.js";
import {
  REPOSITORY_STANDARDS_MAX_CHARS,
  STANDARDS_SECTION_HEADING,
  renderStandardsSection,
  repositoryStandards,
  standardsSection,
  standardsSectionForRole,
} from "./renderStandards.js";

describe("ENGINEERING_STANDARDS", () => {
  it("holds the 19 standards, each with a unique kebab-case id", () => {
    expect(ENGINEERING_STANDARDS).toHaveLength(19);
    const ids = ENGINEERING_STANDARDS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("regression: the old DDD guidance rides the review-decided one-system row, not an id of its own", () => {
    expect(ENGINEERING_STANDARDS.map((s) => s.id)).not.toContain("domain-language");
    const oneSystem = ENGINEERING_STANDARDS.find((s) => s.id === "one-system");
    expect(oneSystem?.decidedBy.kind).toBe("review");
    expect(oneSystem?.text).toContain(
      "names match the domain language already in the code; a business rule lives in the domain or service that owns its concept, never in UI or controllers; entities guard their own invariants; domain concepts are types, not bare primitives; another domain is reached through its service, by id.",
    );
  });

  it("regression: complexity is its own row, decided by its rules and the reviewer, and no-io-in-loops keeps only I/O", () => {
    const row = (id: string) => ENGINEERING_STANDARDS.find((s) => s.id === id)!;
    expect(row("complexity").decidedBy).toEqual({ kind: "rules+review", ruleIds: ["nested-iteration", "superlinear-in-loop"] });
    expect(row("complexity").section).toBe("correctness");
    expect(standardRuleIds(row("no-io-in-loops"))).toEqual(["io-in-loop", "unbounded-query", "cache-bypass"]);
  });

  it("places every standard in a known section", () => {
    for (const s of ENGINEERING_STANDARDS) expect(STANDARD_SECTIONS).toContain(s.section);
  });

  it("names at least one rule id for every rules or rules+review standard, and none for a review-only one", () => {
    for (const s of ENGINEERING_STANDARDS) {
      if (s.decidedBy.kind === "review") expect(standardRuleIds(s)).toEqual([]);
      else expect(standardRuleIds(s).length).toBeGreaterThan(0);
    }
  });

  it("marks only review and rules+review standards as reviewed", () => {
    for (const s of ENGINEERING_STANDARDS) expect(isReviewedStandard(s)).toBe(s.decidedBy.kind !== "rules");
  });

  it("applies every ui standard to UI changes only", () => {
    const ui = ENGINEERING_STANDARDS.filter((s) => s.section === "ui");
    expect(ui.length).toBeGreaterThan(0);
    for (const s of ui) expect(s.appliesTo).toBe("ui");
  });
});

describe("renderStandardsSection", () => {
  it("opens with the heading and carries every standard's id and text", () => {
    const block = renderStandardsSection();
    expect(block.startsWith(STANDARDS_SECTION_HEADING)).toBe(true);
    for (const s of ENGINEERING_STANDARDS) expect(block).toContain(`- ${s.id}: ${s.text}`);
  });

  it("skips a section with no standards", () => {
    const only = ENGINEERING_STANDARDS.filter((s) => s.section === "tests");
    const block = renderStandardsSection(only);
    expect(block).toContain("Tests:");
    expect(block).not.toContain("Structure:");
  });
});

describe("standardsSectionForRole", () => {
  it.each(["code", "review", undefined])("returns the block for the %s role", (role) => {
    expect(standardsSectionForRole(role)).toBe(renderStandardsSection());
  });

  it.each(["plan", "verify", "explore", "chat", "utility"])("returns nothing for the %s role", (role) => {
    expect(standardsSectionForRole(role)).toBeUndefined();
  });

  it("regression: a code child renders its owner repository's override", () => {
    expect(standardsSectionForRole("code", "Use the house style.")).toBe(standardsSection("Use the house style."));
    expect(standardsSectionForRole("explore", "Use the house style.")).toBeUndefined();
  });
});

describe("standardsSection", () => {
  it("is the registry's block with no override, or a blank one", () => {
    expect(standardsSection()).toBe(renderStandardsSection());
    expect(standardsSection("   ")).toBe(renderStandardsSection());
  });

  it("regression: a repository's override replaces the registry's text, framed as repository guidance and capped", () => {
    const out = standardsSection(`  ${"x".repeat(REPOSITORY_STANDARDS_MAX_CHARS + 1)}  `);
    expect(out).not.toContain(STANDARDS_SECTION_HEADING);
    expect(out.startsWith("[Repository engineering guidance.")).toBe(true);
    expect(out.split("\n").at(-1)).toHaveLength(REPOSITORY_STANDARDS_MAX_CHARS);
    expect(repositoryStandards(" a ")).toBe("a");
    expect(repositoryStandards(undefined)).toBeUndefined();
  });
});
