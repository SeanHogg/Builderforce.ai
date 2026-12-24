import { describe, expect, it } from "vitest";
import { GRAMMAR_BY_EXT, grammarOf, isExported, TREE_SITTER_GRAMMAR_WASMS, treeSitterLanguageOf } from "../grammars.js";
import { treeSitterSymbolExtractor } from "./node-tree-sitter.js";

describe("C and C++ grammar rows", () => {
  it("map C to the C grammar and every C++ extension (and .h headers) to the C++ grammar, in the one table", () => {
    expect(treeSitterLanguageOf("src/a.c")).toBe("c");
    for (const ext of ["cpp", "cc", "cxx", "hpp", "hh", "hxx", "h"]) expect(treeSitterLanguageOf(`src/a.${ext}`), ext).toBe("cpp");
    expect(TREE_SITTER_GRAMMAR_WASMS).toEqual(expect.arrayContaining(["tree-sitter-c.wasm", "tree-sitter-cpp.wasm"]));
    expect(grammarOf("a.c")?.family).toBe("c");
    expect(Object.keys(GRAMMAR_BY_EXT)).toContain("cpp");
  });

  it("treats a static C function as file-private", () => {
    expect(isExported("c", "f", "static int f(void) {")).toBe(false);
    expect(isExported("c", "f", "int f(void) {")).toBe(true);
  });

  it("extracts C functions (pointer-returning too), structs and typedefs", async () => {
    const source = "struct box { int v; };\nint total(int *rows, int n) { return n; }\nchar *name_of(int id) { return 0; }\ntypedef int count_t;\n";
    const symbols = await treeSitterSymbolExtractor().extract("src/a.c", source);
    expect(symbols.map((s) => `${s.kind}:${s.name}`)).toEqual(["struct:box", "function:total", "function:name_of", "type:count_t"]);
  });

  it("extracts C++ namespaces, classes, in-class and out-of-line methods, and templates", async () => {
    const source = [
      "namespace n {", "class Box : public Base { public: int go(int x) { return x; } };",
      "int Box::total(int f) { return f; }", "}", "template <typename T> T* top(T x) { return nullptr; }", "",
    ].join("\n");
    const symbols = await treeSitterSymbolExtractor().extract("src/a.cpp", source);
    expect(symbols.map((s) => `${s.kind}:${s.name}`).sort()).toEqual(["class:Box", "function:top", "method:go", "method:total", "module:n"]);
  });

  it("regression: extracts C++ functions and methods that return a reference", async () => {
    const source = "int& Box::at(int i) { return v[i]; }\nconst Row& first(const Rows& rows) { return rows[0]; }\nclass Box { int& get() { return v; } };\n";
    const symbols = await treeSitterSymbolExtractor().extract("src/a.cpp", source);
    expect(symbols.map((s) => `${s.kind}:${s.name}`).sort()).toEqual(["class:Box", "function:first", "method:at", "method:get"]);
  });
});
