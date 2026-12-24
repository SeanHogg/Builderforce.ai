import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { syntaxLanguageOf } from "./languages.js";
import { syntaxUnits } from "./syntaxUnits.js";

const syntax = duplicateSyntaxPort();

/** Real parse (the installed grammars; these inputs are rejected by the 0.1.13 and 0.1.19 builds alike): the unit names, skipped units and error regions `syntaxUnits` reads. */
async function read(path: string, source: string) {
  const lang = syntaxLanguageOf(path)!;
  const got = await syntax(path, source, (root) => {
    const { units, skipped, errorRegions } = syntaxUnits(root, lang, source);
    return { units: units.map((u) => u.nameNode.text), skipped, errorRegions };
  });
  expect(got).toBeDefined();
  return got!;
}

describe("tree-sitter error regions: lost code is counted even beside a skipped unit", () => {
  it("regression: an ERROR holding a skipped unit AND lost code outside it counts as a region", async () => {
    // The Python grammar wraps the whole module in one ERROR: `good` is skipped inside it, and the `with` block (with `lost`
    // and `f`) is code no skipped unit stands for.
    const source = "def good(b):\n    return b\n\nwith x:\n    lost = compute(1, 2) @@\n    def f(a):\n        return a\n";
    expect(await read("src/lost.py", source)).toEqual({ units: [], skipped: 1, errorRegions: 1 });
  });

  it("regression: an ERROR holding only a skipped unit is still no region (the skipped count stands for it)", async () => {
    const source = "class K:\n    lost = compute(1, 2) @@\n    def f(self):\n        return 1\n\ndef good(b):\n    return b\n";
    expect(await read("src/k.py", source)).toEqual({ units: ["good"], skipped: 1, errorRegions: 0 });
  });

  it("regression: an ERROR inside an unnamed unit-typed node (an anonymous C++ struct) counts as a region", async () => {
    // `struct_specifier` is a unit type, but an anonymous one has no name: it is no unit, so its error is lost code.
    const source = "struct { int x = @; } s;\nint good(int a) { return a; }\n";
    expect(await read("src/anon.cpp", source)).toEqual({ units: ["good"], skipped: 0, errorRegions: 1 });
  });
});
