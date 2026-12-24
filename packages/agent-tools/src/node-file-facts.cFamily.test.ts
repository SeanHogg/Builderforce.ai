import { describe, expect, it } from "vitest";
import { treeSitterLanguageOf } from "@builderforce/code/parse/node";
import { FILE_FACTS_LANGUAGES } from "./knowledge/facts/fileFactsOf.js";
import { extractFileFacts, hasFileFacts } from "./node-file-facts.js";

// `@builderforce/code`'s C/C++ grammar rows turn on symbol extraction for C/C++ everywhere; file facts are a separate,
// explicit decision: they stay OFF for C and C++ (FILE_FACTS_LANGUAGES lists JS/TS and Python only).
describe("file facts for C and C++", () => {
  it("regression: FILE_FACTS_LANGUAGES is JS/TS and Python only, so a C/C++ file has a grammar but no facts", async () => {
    expect([...FILE_FACTS_LANGUAGES].sort()).toEqual(["javascript", "python", "tsx", "typescript"]);
    for (const path of ["src/a.c", "src/a.h", "src/a.cpp"]) {
      expect(treeSitterLanguageOf(path), path).toBeDefined();
      expect(hasFileFacts(path), path).toBe(false);
      expect(await extractFileFacts(path, "int f(void) { return 0; }\n"), path).toBeUndefined();
    }
  });
});
