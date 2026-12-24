import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { findDuplicateGroups } from "../group.js";
import { languageGroup, languageLabel } from "../languages.js";
import { NAMES_A } from "../testFixtures.js";
import type { FileFingerprint } from "../types.js";
import { FIXTURES_B } from "./syntaxFixturesMore.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";

const syntax = duplicateSyntaxPort();
const c = FIXTURES_B.find((f) => f.language === "c")!;

async function fp(path: string, text: string): Promise<FileFingerprint> {
  const errors: unknown[] = [];
  const print = await syntaxFingerprint(path, text, `h:${path}`, syntax, (e) => errors.push(e));
  expect(errors.map(String)).toEqual([]);
  return print;
}

const PAD = `${"    t += n * 2 + 1;\n".repeat(8)}    return t;\n}\n`;

describe("tree-sitter front end: C and C++ are one family", () => {
  it("regression: the rows name C and C++ one grouping family and label C#, C++", () => {
    expect(languageGroup("c")).toBe("c-family");
    expect(languageGroup("cpp")).toBe("c-family");
    expect(languageGroup("rust")).toBe("rust");
    expect(languageLabel("c_sharp")).toBe("C#");
    expect(languageLabel("cpp")).toBe("C++");
    expect(languageLabel("rust")).toBe("rust");
  });

  it("regression: the same C function in a .c file (C grammar) and a .h header (C++ grammar) hashes alike and is an exact group", async () => {
    const a = await fp("src/a.c", c.impl(NAMES_A));
    const b = await fp("src/b.h", c.impl(NAMES_A));
    const ua = a.units.find((u) => u.name === NAMES_A.fn)!;
    const ub = b.units.find((u) => u.name === NAMES_A.fn)!;
    expect([ua.language, ub.language]).toEqual(["c", "cpp"]);
    expect(ua.hash).toBe(ub.hash);
    const exact = findDuplicateGroups([a, b]).filter((g) => g.match === "exact");
    expect(exact.some((g) => ["src/a.c", "src/b.h"].every((p) => g.members.some((m) => m.path === p)))).toBe(true);
  });

  it("regression: `int f(void)` takes no parameter, in C and in a C++ header", async () => {
    for (const path of ["src/a.c", "src/a.h"]) {
      const unit = (await fp(path, `int f(void) {\n    int t = 0;\n    int n = 3;\n${PAD}`)).units[0]!;
      expect(unit.arity, path).toBe(0);
    }
  });

  it("regression: an out-of-line C++ method is a method named by its bare name, reported as Box::total", async () => {
    const unit = (await fp("src/box.cpp", `int Box::total(int f) {\n    int t = 0;\n    int n = f;\n${PAD}`)).units[0]!;
    expect(unit.kind).toBe("method");
    expect(unit.name).toBe("total");
    expect(unit.qualifiedName).toBe("Box::total");
    expect(unit.arity).toBe(1);
  });
});
