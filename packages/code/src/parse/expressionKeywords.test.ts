import { describe, expect, it } from "vitest";
import { EXPRESSION_KEYWORDS, EXPRESSION_OR_OPERATOR_KEYWORDS, OPERATOR_KEYWORDS } from "./expressionKeywords.js";

describe("expressionKeywords", () => {
  it("regression: the base set holds every keyword an expression follows", () => {
    for (const k of ["return", "yield", "await", "throw", "case", "else", "in", "of", "typeof", "void", "do"]) {
      expect(EXPRESSION_KEYWORDS.has(k)).toBe(true);
    }
    expect(EXPRESSION_KEYWORDS.has("default")).toBe(false);
    expect(EXPRESSION_KEYWORDS.has("new")).toBe(false);
  });

  it("regression: the operator additions extend the base without changing it", () => {
    for (const k of ["instanceof", "new", "delete"]) {
      expect(OPERATOR_KEYWORDS.has(k)).toBe(true);
      expect(EXPRESSION_OR_OPERATOR_KEYWORDS.has(k)).toBe(true);
    }
    for (const k of EXPRESSION_KEYWORDS) expect(EXPRESSION_OR_OPERATOR_KEYWORDS.has(k)).toBe(true);
  });
});
