import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";

const syntax = duplicateSyntaxPort();

/** `tally` over `rows: List<T>`, reading `rows.M` four times: the member and the type argument are the only variables. */
const tally = (member: string, type: string): string =>
  `fun tally(rows: List<${type}>, n: Int): Int {\n    var t = 0\n${`    t += rows.${member} * n + 1\n`.repeat(4)}    return t\n}\n`;

/** The exact hash of each source's `tally`, measured as its own file (no parse errors allowed). */
async function tallyHashes(...sources: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const [i, text] of sources.entries()) {
    const errors: unknown[] = [];
    const print = await syntaxFingerprint(`src/T${i}.kt`, text, `h${i}`, syntax, (e) => errors.push(e));
    expect(errors.map(String)).toEqual([]);
    const unit = print.units.find((u) => u.name === "tally");
    expect(unit, `src/T${i}.kt measures tally`).toBeDefined();
    out.push(unit!.hash);
  }
  return out;
}

describe("tree-sitter-grammars Kotlin: names kept as written", () => {
  it("regression: two copies that differ only in a member name (`.count` vs `.size`) never share a hash", async () => {
    const [count, size] = await tallyHashes(tally("count", "Row"), tally("size", "Row"));
    expect(count).not.toBe(size);
  });

  it("regression: two copies that differ only in a type name (`List<Row>` vs `List<Col>`) never share a hash", async () => {
    const [row, col] = await tallyHashes(tally("size", "Row"), tally("size", "Col"));
    expect(row).not.toBe(col);
  });

  it("a renamed parameter alone is still an exact copy (bindings stay placeholders)", async () => {
    const renamed = tally("size", "Row").replaceAll("rows", "items");
    const [a, b] = await tallyHashes(tally("size", "Row"), renamed);
    expect(a).toBe(b);
  });
});
