import { describe, expect, it } from "vitest";
import { normalizeAtHashSlug, normalizeHyphenSlug } from "./string-normalization.js";

describe("slug normalizers", () => {
  it("regression: each keeps its own characters, prefix and edge rules", () => {
    const cases: Array<[input: string, hyphen: string, atHash: string]> = [
      ["#General Chat", "#general-chat", "general-chat"],
      ["@@ops_team", "@@ops_team", "ops-team"],
      ["# spaced", "#-spaced", "spaced"],
      ["a \t! b", "a-b", "a-b"],
      [".dots.", "dots", "dots"],
      ["_edge_", "_edge_", "edge"],
      ["v1.2+x", "v1.2+x", "v1-2-x"],
      ["###", "###", ""],
      ["   ", "", ""],
    ];
    for (const [input, hyphen, atHash] of cases) {
      expect(normalizeHyphenSlug(input)).toBe(hyphen);
      expect(normalizeAtHashSlug(input)).toBe(atHash);
    }
  });
});
