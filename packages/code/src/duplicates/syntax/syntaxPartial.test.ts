import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { NAMES_A } from "../testFixtures.js";
import { FIXTURES_A } from "./syntaxFixtures.js";
import { FIXTURES_B } from "./syntaxFixturesMore.js";
import { partialParseError, syntaxFingerprint } from "./syntaxFingerprint.js";

const syntax = duplicateSyntaxPort();
const rust = FIXTURES_A.find((f) => f.language === "rust")!;
const swift = FIXTURES_B.find((f) => f.language === "swift")!;

async function measure(path: string, text: string) {
  const errors: unknown[] = [];
  const print = await syntaxFingerprint(path, text, "h", syntax, (e) => errors.push(e));
  return { print, errors: errors.map(String) };
}

describe("tree-sitter front end: a file with a syntax error keeps its clean units", () => {
  it("regression: a repack.rs-style multi-line inner attribute (rejected by the 0.1.13 Rust grammar) no longer drops the file", async () => {
    // tree-sitter-rust in tree-sitter-wasms 0.1.13 reads the `#![cfg_attr(` line as a shebang and the rest as an ERROR node.
    const attr = '#![cfg_attr(\n    feature = "nightly",\n    feature(portable_simd)\n)]\n\n';
    const { print, errors } = await measure("src/repack.rs", attr + rust.impl(NAMES_A) + "\n" + rust.other("wrapText"));
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn, "wrapText"]);
    // The ERROR node holds no unit, so the lost attribute is one error region outside any unit: `skippedUnits` is a lower bound.
    expect(print.partial).toEqual({ errorLine: 2, skippedUnits: 0, errorRegions: 1 });
    expect(print.parseErrors).toBeUndefined();
    expect(errors).toEqual([
      "Error: src/repack.rs: partly measured, the rust parser reported a syntax error near line 2; 0 unit(s) skipped, 1 error region(s) outside any unit",
    ]);
  });

  it("regression: a Swift #expect macro call (rejected by the Swift grammar) skips only its own function", async () => {
    const source = `import Testing\n\nfunc checks() {\n    #expect(1 == 1)\n}\n\n${swift.impl(NAMES_A)}`;
    const { print, errors } = await measure("Sources/ConfigChecks.swift", source);
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn]);
    // The grammar inserts a MISSING identifier right after `{` on line 3, the first error node in the tree.
    expect(print.partial).toEqual({ errorLine: 3, skippedUnits: 1, errorRegions: 0 });
    expect(print.parseErrors).toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Sources\/ConfigChecks\.swift: partly measured, the swift parser reported a syntax error near line \d+; 1 unit\(s\) skipped, 0 error region\(s\) outside any unit$/);
  });

  it("regression: a file whose error leaves no clean unit is still unmeasured, with today's message", async () => {
    const { print, errors } = await measure("src/bad.rs", "pub fn broken( {\n  let = ;\n");
    expect(print).toEqual({ path: "src/bad.rs", contentHash: "h", units: [], parseErrors: 1 });
    expect(errors[0]).toMatch(/not measured, the rust parser reported a syntax error near line \d+$/);
  });

  it("regression: partialParseError names the path, language, line, skipped count and unit-free error regions", () => {
    expect(partialParseError("a/b.rs", "rust", { errorLine: 7, skippedUnits: 3, errorRegions: 2 }).message)
      .toBe("a/b.rs: partly measured, the rust parser reported a syntax error near line 7; 3 unit(s) skipped, 2 error region(s) outside any unit");
  });
});
