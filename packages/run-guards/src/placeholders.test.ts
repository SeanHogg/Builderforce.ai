import { describe, expect, it } from "vitest";
import { detectPlaceholderMarkers, findPlaceholders, placeholderLines } from "./placeholders.js";

describe("findPlaceholders", () => {
  it("names the line and the label, in source order", () => {
    const text = "const a = 1;\nreturn undefined; // TODO: wire up the actual signal\n// In a real system, this would persist";
    expect(findPlaceholders(text)).toEqual([
      { label: "unfinished-work comment", line: "return undefined; // TODO: wire up the actual signal" },
      { label: "TODO/FIXME marker", line: "return undefined; // TODO: wire up the actual signal" },
      { label: '"in a real …" stub aside', line: "// In a real system, this would persist" },
    ]);
  });

  it("reports every line a repeated pattern hits, not just the first", () => {
    const text = "// mock data one\nconst x = 1;\n// mock data two";
    expect(findPlaceholders(text).filter((m) => m.label === "mock value stub").map((m) => m.line)).toEqual([
      "// mock data one",
      "// mock data two",
    ]);
  });

  it("scans prose markers in comments only: product copy in a string is not unfinished work", () => {
    expect(findPlaceholders('<input placeholder="For now, search by name" />')).toEqual([]);
    expect(findPlaceholders('const u = "https://example.com/todo";')).toEqual([]);
  });

  it("caps a long line and trims it", () => {
    const [m] = findPlaceholders(`   // TODO ${"x".repeat(400)}`);
    expect(m!.line.length).toBe(160);
    expect(m!.line.startsWith("// TODO")).toBe(true);
  });

  it("regression: ONE table — the union of the Brain's comment markers and the cloud's patterns", () => {
    // Brain-only before: prose markers in a comment.
    expect(detectPlaceholderMarkers("// Let me use that approach instead")).toContain("model reasoning left in source");
    expect(detectPlaceholderMarkers("// for now we skip auth")).toContain("for-now comment");
    expect(detectPlaceholderMarkers("// the proper implementation would stream")).toContain("proper-implementation aside");
    expect(detectPlaceholderMarkers("// not yet wired")).toContain("not-wired comment");
    // Cloud-only before: structural tells and announced stubs (the Brain now flags these on a write).
    expect(detectPlaceholderMarkers("const to = 'a@example.com';")).toContain("placeholder example/secret literal");
    expect(detectPlaceholderMarkers("return null as unknown as User;")).toContain("type-cast empty return");
    expect(detectPlaceholderMarkers("// In a real system, this would write to a log")).toContain('"in a real …" stub aside');
    // Cloud-only before: the cloud's whole-content scan now also reads comment prose the Brain caught.
    expect(detectPlaceholderMarkers("// I'll fix this later")).toContain("model reasoning left in source");
    // Both before: the not-implemented throw.
    expect(detectPlaceholderMarkers("throw new Error('not implemented');")).toContain("not-implemented throw");
  });
});

describe("placeholderLines", () => {
  it("is each distinct offending line once, however many patterns named it", () => {
    expect(placeholderLines("x(); // TODO: later\n// TODO: later\nx(); // TODO: later")).toEqual(["x(); // TODO: later", "// TODO: later"]);
  });
});
