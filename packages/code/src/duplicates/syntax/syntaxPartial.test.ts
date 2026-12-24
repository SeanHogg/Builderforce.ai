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
  it("regression: a repack.rs-style multi-line inner attribute (rejected by the 0.1.13 Rust grammar) is fully measured", async () => {
    // tree-sitter-rust in tree-sitter-wasms 0.1.13 read the `#![cfg_attr(` line as a shebang and the rest as an ERROR node; 0.24 parses it.
    const attr = '#![cfg_attr(\n    feature = "nightly",\n    feature(portable_simd)\n)]\n\n';
    const { print, errors } = await measure("src/repack.rs", attr + rust.impl(NAMES_A) + "\n" + rust.other("wrapText"));
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn, "wrapText"]);
    expect(print.partial).toBeUndefined();
    expect(print.parseErrors).toBeUndefined();
    expect(errors).toEqual([]);
  });

  it("regression: a Swift #expect macro call (rejected by the old Swift grammar) is fully measured", async () => {
    const source = `import Testing\n\nfunc checks() {\n    #expect(1 == 1)\n}\n\n${swift.impl(NAMES_A)}`;
    const { print, errors } = await measure("Sources/ConfigChecks.swift", source);
    // `checks` is below MIN_UNIT_TOKENS, so the measured unit is the fixture alone; no error is reported.
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn]);
    expect(print.partial).toBeUndefined();
    expect(errors).toEqual([]);
  });

  it("a function with a syntax error is skipped and its clean neighbours are measured", async () => {
    const broken = "\npub fn broken(x: u32) -> u32 {\n    let = ;\n    x\n}\n\n";
    const { print, errors } = await measure("src/partial.rs", rust.impl(NAMES_A) + broken + rust.other("wrapText"));
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn, "wrapText"]);
    expect(print.partial).toEqual({ errorLine: 21, skippedUnits: 1, errorRegions: 0 });
    expect(print.parseErrors).toBeUndefined();
    expect(errors).toEqual([
      "Error: src/partial.rs: partly measured, the rust parser reported a syntax error near line 21; 1 unit(s) skipped, 0 error region(s) outside any unit",
    ]);
  });

  it("an ERROR span outside any unit is one error region, and the file's units are measured", async () => {
    const { print, errors } = await measure("src/region.rs", "@@@ ;\n\n" + rust.impl(NAMES_A) + "\n" + rust.other("wrapText"));
    expect(print.units.map((u) => u.name)).toEqual([NAMES_A.fn, "wrapText"]);
    expect(print.partial).toEqual({ errorLine: 1, skippedUnits: 0, errorRegions: 1 });
    expect(errors).toEqual([
      "Error: src/region.rs: partly measured, the rust parser reported a syntax error near line 1; 0 unit(s) skipped, 1 error region(s) outside any unit",
    ]);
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
