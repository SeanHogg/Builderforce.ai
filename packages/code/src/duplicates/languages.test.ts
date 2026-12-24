import { describe, expect, it } from "vitest";
import { fnv1a64Hex } from "../hash/fnv.js";
import { duplicateFingerprint } from "./fingerprint.js";
import { findDuplicateGroups } from "./group.js";
import { DUPLICATE_LANGUAGES, duplicateLanguageOf, JS_LANGUAGE, JS_ONLY, unitLanguage } from "./languages.js";
import { classImpl, impl, NAMES_A, other } from "./testFixtures.js";
import { nativeParse } from "./testParse.js";
import { DETECTOR_VERSION, type CodeUnit, type FileFingerprint } from "./types.js";

describe("duplicateLanguageOf", () => {
  it("reads every JS/TS flavour as js and every tree-sitter row by its grammar", () => {
    for (const p of ["a.ts", "a.tsx", "a.js", "a.jsx", "a.mjs", "a.cjs", "a.mts", "a.cts"]) expect(duplicateLanguageOf(p)).toBe(JS_LANGUAGE);
    expect(["a.rs", "a.py", "a.go", "A.java", "A.cs", "a.php", "a.rb", "a.kt", "a.kts", "a.swift", "a.c", "a.cpp", "a.h", "a.hpp"].map(duplicateLanguageOf))
      .toEqual(["rust", "python", "go", "java", "c_sharp", "php", "ruby", "kotlin", "kotlin", "swift", "c", "cpp", "cpp", "cpp"]);
  });

  it("reads nothing for a file the detector cannot fingerprint", () => {
    for (const p of ["README.md", "a.json", "a.sql", "a.sh", "Makefile"]) expect(duplicateLanguageOf(p)).toBeUndefined();
  });

  it("lists js first, then every tree-sitter row, and js alone for a host without the port", () => {
    expect(DUPLICATE_LANGUAGES[0]).toBe(JS_LANGUAGE);
    expect(DUPLICATE_LANGUAGES).toEqual(expect.arrayContaining(["rust", "python", "go", "java", "c_sharp", "php", "ruby", "kotlin", "swift", "c", "cpp"]));
    expect(JS_ONLY).toEqual([JS_LANGUAGE]);
    expect(unitLanguage({})).toBe(JS_LANGUAGE);
    expect(unitLanguage({ language: "rust" })).toBe("rust");
  });
});

/** Two units with the same token shape (hash, signatures) in two files. */
function twin(path: string, language?: string): FileFingerprint {
  const signature = Array.from({ length: 64 }, (_, i) => i * 7919);
  const unit: CodeUnit = {
    path, name: `f_${path.length}`, kind: "function", exported: false, startLine: 1, endLine: 20, tokens: 120, hash: "same-shape",
    signature, bodySignature: signature, bodyTokens: 100, shingles: 80, idSignature: signature.slice(0, 32), arity: 2,
    ...(language ? { language } : {}),
  };
  return { path, contentHash: path, units: [unit] };
}

describe("grouping across languages", () => {
  it("never groups a JS unit with a Rust unit of the same token shape", () => {
    expect(findDuplicateGroups([twin("src/a.ts"), twin("src/b.rs", "rust")])).toEqual([]);
  });

  it("still groups two units of one language with that shape (the control)", () => {
    expect(findDuplicateGroups([twin("src/a.ts"), twin("src/bb.ts")]).map((g) => g.match)).toEqual(["exact"]);
    expect(findDuplicateGroups([twin("src/a.rs", "rust"), twin("src/bb.rs", "rust")]).map((g) => g.match)).toEqual(["exact"]);
  });
});

describe("the JS/TS front end", () => {
  it("regression: JS/TS fingerprints are byte-identical to the v11 detector's (only the cache version moved)", async () => {
    const source = impl(NAMES_A) + classImpl("Box", NAMES_A) + other("wrap");
    const digests: Record<string, string> = {};
    for (const path of ["src/a.ts", "src/a.tsx"]) {
      const print = await duplicateFingerprint(path, source, "h", nativeParse);
      expect(print.units.every((u) => u.language === undefined && u.test === undefined)).toBe(true);
      digests[path] = fnv1a64Hex(JSON.stringify(print));
    }
    // Captured from the v11 detector (before the tree-sitter front end) on these exact fixtures.
    expect(digests).toEqual({ "src/a.ts": "3b837e302ce45355", "src/a.tsx": "61d5ad06734e26cd" });
    expect(DETECTOR_VERSION).toBe(13);
  });
});
