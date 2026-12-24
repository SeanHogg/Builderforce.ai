import { describe, expect, it, vi } from "vitest";

// A grammar whose parser returns no tree: web-tree-sitter ≥0.25 types `parse()` as `Tree | null`.
vi.mock("./wasmLoader.js", () => {
  class NullParser {
    setLanguage(): void {}
    parse(): null { return null; }
    delete(): void {}
  }
  return {
    wasmLocator: () => ({ runtime: "stub-runtime.wasm", grammar: (f: string) => f }),
    loadGrammar: async () => ({ Parser: NullParser, lang: { abiVersion: 15 }, query: () => ({ captures: () => [] }) }),
  };
});

const { parseSource, treeSitterSymbolExtractor } = await import("./node-tree-sitter.js");
const { extractSymbols } = await import("../symbols.js");

describe("a parser that returns no tree", () => {
  it("regression: parseSource gives undefined and never calls the reader", async () => {
    const read = vi.fn();
    expect(await parseSource("src/a.rs", "fn main() {}\n", read)).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });

  it("regression: the symbol extractor falls back to the regex extractor's symbols", async () => {
    const source = "pub fn total(rows: &[u32]) -> u32 {\n    rows.iter().sum()\n}\n";
    const symbols = await treeSitterSymbolExtractor().extract("src/total.rs", source);
    expect(symbols).toEqual(extractSymbols("src/total.rs", source));
    expect(symbols.map((s) => s.name)).toContain("total");
  });
});
