import { describe, expect, it } from "vitest";
import {
  extOf, GRAMMAR_BY_EXT, grammarOf, isExported, TREE_SITTER_GRAMMAR_WASMS, TREE_SITTER_RUNTIME_WASM, treeSitterLanguageOf,
} from "../grammars.js";

describe("grammar registry", () => {
  it("names the 11 languages of the native index", () => {
    const languages = new Set(Object.keys(GRAMMAR_BY_EXT).map((ext) => treeSitterLanguageOf(`a.${ext}`)));
    for (const language of ["typescript", "tsx", "javascript", "python", "go", "rust", "java", "c_sharp", "php", "ruby", "kotlin", "swift"]) {
      expect(languages.has(language)).toBe(true);
    }
  });

  it("lists each grammar wasm once, for a bundler to copy", () => {
    expect(new Set(TREE_SITTER_GRAMMAR_WASMS).size).toBe(TREE_SITTER_GRAMMAR_WASMS.length);
    expect(TREE_SITTER_RUNTIME_WASM).toBe("web-tree-sitter.wasm");
  });

  it("reads an extension from posix and windows paths alike", () => {
    expect(extOf("src/App.TSX")).toBe("tsx");
    expect(extOf("src\\lib\\main.go")).toBe("go");
    expect(extOf("Makefile")).toBe("");
    expect(extOf(".gitignore")).toBe("");
  });

  it("has no grammar for a language it does not parse", () => {
    expect(grammarOf("notes.md")).toBeUndefined();
    expect(treeSitterLanguageOf("query.sql")).toBeUndefined();
  });

  it("applies each family's visibility rule", () => {
    expect(isExported("js", "a", "export function a() {}")).toBe(true);
    expect(isExported("js", "a", "function a() {}")).toBe(false);
    expect(isExported("python", "_a", "def _a():")).toBe(false);
    expect(isExported("go", "Find", "func Find() {}")).toBe(true);
    expect(isExported("go", "find", "func find() {}")).toBe(false);
    expect(isExported("rust", "f", "pub fn f() {}")).toBe(true);
    expect(isExported("oo", "m", "private void m() {}")).toBe(false);
  });

  it("regression: a windows-separated path resolves its grammar (extOf no longer depends on walk/glob)", () => {
    expect(treeSitterLanguageOf("src\\billing.ts")).toBe("typescript");
  });
});
