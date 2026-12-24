import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { findDuplicateGroups } from "../group.js";
import { NAMES_A, NAMES_B } from "../testFixtures.js";
import type { FileFingerprint } from "../types.js";
import { FIXTURES_A, type LanguageFixture } from "./syntaxFixtures.js";
import { FIXTURES_B } from "./syntaxFixturesMore.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";
import type { SyntaxParse } from "./types.js";

const syntax = duplicateSyntaxPort();
const ALL: readonly LanguageFixture[] = [...FIXTURES_A, ...FIXTURES_B];

const fileText = (fx: LanguageFixture, units: readonly string[], tag: string): string => (fx.file ? fx.file(units, tag) : units.join("\n"));

/** A fingerprint that must parse cleanly: a fixture the grammar rejects fails here, never silently. */
async function fp(path: string, text: string): Promise<FileFingerprint> {
  const errors: unknown[] = [];
  const print = await syntaxFingerprint(path, text, `h:${path}`, syntax, (e) => errors.push(e));
  expect(errors.map(String)).toEqual([]);
  return print;
}

const coversBoth = (paths: readonly string[]) => (g: { members: ReadonlyArray<{ path: string }> }): boolean =>
  paths.every((p) => g.members.some((m) => m.path === p));

describe.each(ALL)("tree-sitter front end: $language", (fx) => {
  const a = `src/a.${fx.ext}`;
  const b = `src/b.${fx.ext}`;
  const implA = (): string => fileText(fx, [fx.impl(NAMES_A)], "A");

  it("fingerprints its units, stamped with the language", async () => {
    const print = await fp(a, implA());
    expect(print.units.length).toBeGreaterThan(0);
    expect(print.units.every((u) => u.language === fx.language && u.tokens >= 50)).toBe(true);
    expect(print.units.some((u) => u.name === NAMES_A.fn)).toBe(true);
  });

  it("a renamed copy is an exact group", async () => {
    const groups = findDuplicateGroups([await fp(a, implA()), await fp(b, fileText(fx, [fx.impl(NAMES_B)], "B"))]);
    expect(groups.filter((g) => g.match === "exact").some(coversBoth([a, b]))).toBe(true);
  });

  it("a lightly edited copy is a near group, not an exact one", async () => {
    const groups = findDuplicateGroups([await fp(a, implA()), await fp(b, fileText(fx, [fx.impl(NAMES_B, true)], "B"))]);
    expect(groups.filter((g) => g.match === "near").some(coversBoth([a, b]))).toBe(true);
    expect(groups.filter((g) => g.match === "exact").some(coversBoth([a, b]))).toBe(false);
  });

  it("two unrelated functions form no group", async () => {
    const groups = findDuplicateGroups([await fp(a, implA()), await fp(b, fileText(fx, [fx.other("wrapText")], "B"))]);
    expect(groups).toEqual([]);
  });

  it("a test unit is excluded by default and grouped only with includeTests", async () => {
    const names = fx.asTest.rename ? fx.asTest.rename(NAMES_B) : NAMES_B;
    const unit = fx.asTest.mark ? fx.asTest.mark(fx.impl(names)) : fx.impl(names);
    const testPath = fx.asTest.path ? fx.asTest.path(b) : b;
    const prints = [await fp(a, implA()), await fp(testPath, fileText(fx, [unit, fx.other("pad")], "B"))];
    expect(findDuplicateGroups(prints)).toEqual([]);
    expect(findDuplicateGroups(prints, { includeTests: true }).some(coversBoth([a, testPath]))).toBe(true);
  });
});

describe("tree-sitter front end: Rust test modules", () => {
  const rust = FIXTURES_A.find((f) => f.language === "rust")!;

  it("marks every unit inside a #[cfg(test)] mod, and #[tokio::test] fns, as test units", async () => {
    const source = `${rust.impl(NAMES_A)}\n#[cfg(test)]\nmod tests {\n    use super::*;\n\n${rust.impl(NAMES_B)}}\n\n#[tokio::test]\n${rust.impl({ ...NAMES_B, fn: "asyncCase" })}`;
    const print = await fp("src/lib.rs", source);
    const byName = new Map(print.units.map((u) => [u.name, u]));
    expect(byName.get(NAMES_A.fn)?.test).toBeUndefined();
    expect(byName.get(NAMES_B.fn)?.test).toBe(true);
    expect(byName.get("asyncCase")?.test).toBe(true);
    expect(findDuplicateGroups([print])).toEqual([]);
    expect(findDuplicateGroups([print], { includeTests: true })).not.toEqual([]);
  });

  it("names an impl block by its type, without generics, and its fns as methods", async () => {
    const body = rust.impl(NAMES_A).replace(/^pub fn/, "    pub fn");
    const print = await fp("src/box.rs", `impl<T: Clone> Holder<T> {\n${body}}\n`);
    expect(print.units.find((u) => u.kind === "class")?.name).toBe("Holder");
    expect(print.units.find((u) => u.name === NAMES_A.fn)?.kind).toBe("method");
  });
});

describe("tree-sitter front end: files it does not measure", () => {
  it("reports a file the parser rejects and marks it unmeasured (so no caller caches it)", async () => {
    const errors: unknown[] = [];
    const print = await syntaxFingerprint("src/bad.rs", "pub fn broken( {\n  let = ;\n", "h", syntax, (e) => errors.push(e));
    expect(print).toEqual({ path: "src/bad.rs", contentHash: "h", units: [], parseErrors: 1 });
    expect(String(errors[0])).toMatch(/src\/bad\.rs: not measured, the rust parser reported a syntax error near line \d+/);
  });

  it("reports a grammar that does not load and marks the file unmeasured", async () => {
    const errors: unknown[] = [];
    const noGrammar: SyntaxParse = async () => undefined;
    const print = await syntaxFingerprint("src/a.py", "def f():\n    return 1\n", "h", noGrammar, (e) => errors.push(e));
    expect(print.parseErrors).toBe(1);
    expect(String(errors[0])).toContain("the python tree-sitter grammar could not load");
  });

  it("gives a path with no tree-sitter row (JS/TS, Markdown) no units and never calls the port", async () => {
    let calls = 0;
    const counting: SyntaxParse = async () => { calls += 1; return undefined; };
    expect((await syntaxFingerprint("src/a.ts", "export const a = 1;\n", "h", counting)).units).toEqual([]);
    expect((await syntaxFingerprint("README.md", "# x\n", "h", counting)).units).toEqual([]);
    expect(calls).toBe(0);
  });
});
