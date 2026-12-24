import { describe, expect, it } from "vitest";
import { grammarOf } from "../grammars.js";
import { treeSitterSymbolExtractor } from "./node-tree-sitter.js";

// The C/C++ grammar rows are a DECISION: they turn on tree-sitter symbol extraction for C/C++ in every host, not only in the
// duplicate detector (`parse/grammars.ts`). File facts stay off for them (agent-tools' `node-file-facts.cFamily.test.ts`).
describe("C/C++ grammar rows: symbol extraction is on everywhere", () => {
  it("regression: a .c, .h and .cpp file each resolve a grammar and the symbol extractor reads their functions", async () => {
    for (const path of ["src/a.c", "src/a.h", "src/a.cpp"]) expect(grammarOf(path)?.family, path).toBe("c");
    const extractor = treeSitterSymbolExtractor();
    for (const path of ["src/a.c", "src/a.h", "src/a.cpp"]) {
      const symbols = await extractor.extract(path, "int total(int *rows, int n) { return n; }\n");
      expect(symbols.map((s) => `${s.kind}:${s.name}`), path).toEqual(["function:total"]);
    }
  });
});
