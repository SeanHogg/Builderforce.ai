import { describe, expect, it } from "vitest";
import {
  declaratorListFlags, isCaseConstant, isGeneratorStar, isKey, isLabel, isMemberAccess, isMemberDefinition, isWord, labelNames,
} from "./memberRules.js";
import { rawTokens } from "./normalize.js";

/** Index of the first token equal to `t` in the tokens of `src`. */
const at = (src: string, t: string): [string[], number] => {
  const raws = rawTokens(src);
  return [raws, raws.indexOf(t)];
};

describe("memberRules", () => {
  it("tells words from literals and punctuation", () => {
    expect(isWord("abc")).toBe(true);
    expect(isWord("$x")).toBe(true);
    expect(isWord("1")).toBe(false);
    expect(isWord("{")).toBe(false);
    expect(isWord(undefined)).toBe(false);
  });

  it("regression: member access and case constants", () => {
    const [raws, i] = at("a.b + a?.c", "b");
    expect(isMemberAccess(raws, i)).toBe(true);
    expect(isMemberAccess(raws, raws.indexOf("c"))).toBe(true);
    expect(isMemberAccess(raws, 0)).toBe(false);
    const [r2, j] = at("case X: f();", "X");
    expect(isCaseConstant(r2, j)).toBe(true);
  });

  it("regression: labels are literal at the definition and at break / continue", () => {
    const raws = rawTokens("outer: for (;;) { break outer; }");
    const labels = labelNames(raws);
    expect([...labels]).toEqual(["outer"]);
    expect(isLabel(raws, 0, labels)).toBe(true);
    expect(isLabel(raws, raws.lastIndexOf("outer"), labels)).toBe(true);
    expect(isLabel(raws, raws.indexOf("for"), labels)).toBe(false);
  });

  it("regression: `*` marks a generator only after `{ , ; }` or a modifier, never in `w * h`", () => {
    const [a, i] = at("{ *g() {} }", "*");
    expect(isGeneratorStar(a, i)).toBe(true);
    const [b, j] = at("{ async *g() {} }", "*");
    expect(isGeneratorStar(b, j)).toBe(true);
    const [c, k] = at("w * h", "*");
    expect(isGeneratorStar(c, k)).toBe(false);
  });

  it("regression: a declarator list is open until `;` and a nested bracket opens a fresh level", () => {
    const raws = rawTokens("let a = 1, b: number = 2; x = { k: 1, m: 2 };");
    const flags = declaratorListFlags(raws);
    expect(flags[raws.indexOf("b")]).toBe(true);
    expect(flags[raws.indexOf("m")]).toBe(false);
    const cast = rawTokens("f(x as const, y: 1);");
    expect(declaratorListFlags(cast).some(Boolean)).toBe(false);
  });

  it("regression: keys are words before `:` after `{`, `;` or a comma, in a block, object or type body only", () => {
    const [raws, i] = at("{ a: 1, b: 2 }", "b");
    expect(isKey(raws, i, "obj", false)).toBe(true);
    expect(isKey(raws, i, "obj", true)).toBe(false);
    expect(isKey(raws, i, "cls", false)).toBe(true); // a typed class field `name:` (pinned by the HEAD primitives test)
    expect(isKey(raws, i, "par", false)).toBe(false);
    expect(isKey(raws, raws.indexOf("a"), "blk", false)).toBe(true);
  });

  it("regression: member definitions exist in object and type-body levels, never in a class body", () => {
    const [shorthand, s] = at("{ a, b }", "b");
    expect(isMemberDefinition(shorthand, s, "obj")).toBe(true);
    expect(isMemberDefinition(shorthand, s, "cls")).toBe(false);
    expect(isMemberDefinition(shorthand, s, "blk")).toBe(false);
    const [opt, o] = at("{ a?: T }", "a");
    expect(isMemberDefinition(opt, o, "decl")).toBe(true);
    const [nl, n] = at("{ a: string\n b: number }", "b");
    expect(isMemberDefinition(nl, n, "decl")).toBe(true);
    expect(isMemberDefinition(nl, n, "obj")).toBe(false);
    const [mod, m] = at("{ readonly a: T }", "a");
    expect(isMemberDefinition(mod, m, "decl")).toBe(true);
    const [gen, g] = at("{ *foo() {} }", "foo");
    expect(isMemberDefinition(gen, g, "obj")).toBe(true);
    const [mul, h] = at("{ area: w * h }", "h");
    expect(isMemberDefinition(mul, h, "obj")).toBe(false);
  });
});
