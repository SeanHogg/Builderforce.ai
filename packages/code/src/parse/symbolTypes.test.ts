import { describe, expect, it } from "vitest";
import * as parse from "./index.js";
import { MAX_SYMBOLS_PER_FILE, SYMBOL_KINDS } from "./symbolTypes.js";

describe("symbol vocabulary", () => {
  it("lists every kind once", () => {
    expect(new Set(SYMBOL_KINDS).size).toBe(SYMBOL_KINDS.length);
    expect(SYMBOL_KINDS).toContain("heading");
  });

  it("regression: the /parse entry still exports the vocabulary after it moved out of symbols.ts", () => {
    expect(parse.SYMBOL_KINDS).toBe(SYMBOL_KINDS);
    expect(parse.MAX_SYMBOLS_PER_FILE).toBe(MAX_SYMBOLS_PER_FILE);
    expect(typeof parse.extractSymbols).toBe("function");
  });
});
