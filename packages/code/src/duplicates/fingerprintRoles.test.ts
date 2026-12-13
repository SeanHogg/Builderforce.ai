import { describe, expect, it, vi } from "vitest";
import { duplicateFingerprint } from "./fingerprint.js";
import { classImpl, impl, NAMES_A } from "./testFixtures.js";
import { nativeParse } from "./testParse.js";

/** The class unit's exact-match hash of `source`. */
async function classHash(source: string): Promise<string> {
  const unit = (await duplicateFingerprint("src/box.ts", source, "h", nativeParse)).units.find((u) => u.kind === "class");
  return unit!.hash;
}

/** `classImpl` with typed fields declared first. */
const withFields = (...fields: string[]): string =>
  classImpl("Box", NAMES_A).replace("{\n", `{\n${fields.map((f) => `  ${f}: Row[] = [];\n`).join("")}`);

/** The implementation with a template literal holding `expr` inside the function body. */
const withTemplate = (expr: string): string => impl(NAMES_A).replace("  const mid", `  const note = \`n \${ ${expr} }\`;\n  const mid`);

describe("duplicateFingerprint over the parser's AST", () => {
  it("regression: a renamed typed class field hashes exact (a field is a declaration, so a placeholder)", async () => {
    expect(await classHash(withFields("cache", "seen"))).toBe(await classHash(withFields("memo", "keys")));
  });

  it("regression: two functions whose template expressions differ do not hash exact", async () => {
    const a = await duplicateFingerprint("src/a.ts", withTemplate("{a: 1}"), "a", nativeParse);
    const b = await duplicateFingerprint("src/b.ts", withTemplate("{b: 1}"), "b", nativeParse);
    expect(a.units[0]!.hash).not.toBe(b.units[0]!.hash);
    expect(a.units[0]!.hash).toBe((await duplicateFingerprint("src/c.ts", withTemplate("{a: 1}"), "c", nativeParse)).units[0]!.hash);
  });

  it("regression: the same source hashes equal as .js and .ts (a TemplateElement range excludes its delimiters in one AST, includes them in the other)", async () => {
    const source = [
      "export function build(rows, factor) {",
      "  const out = [];",
      "  for (const row of rows) {",
      "    if (row.active && row.count > 0) {",
      "      out.push(`${row.name}: ${row.count * factor} of ${rows.length}`);",
      "    } else if (row.pending) {",
      "      out.push(`pending ${row.name}`);",
      "    }",
      "  }",
      "  const label = `total ${out.length} (${factor})`;",
      "  return { label, rows: out, count: out.length };",
      "}",
      "",
    ].join("\n");
    const js = await duplicateFingerprint("src/build.js", source, "h", nativeParse);
    const ts = await duplicateFingerprint("src/build.ts", source, "h", nativeParse);
    expect(js.units).toHaveLength(1);
    expect(js.units[0]!.hash).toBe(ts.units[0]!.hash);
    expect(js.units[0]!.tokens).toBe(ts.units[0]!.tokens);
  });

  it("regression: comments inside a unit add no tokens", async () => {
    const plain = await duplicateFingerprint("src/a.ts", impl(NAMES_A), "a", nativeParse);
    const commented = await duplicateFingerprint("src/a.ts", impl(NAMES_A).replace("  const mid", "  // the middle\n  /* of it */ const mid"), "a", nativeParse);
    expect(commented.units[0]!.tokens).toBe(plain.units[0]!.tokens);
    expect(commented.units[0]!.hash).toBe(plain.units[0]!.hash);
  });

  it("regression: a file with syntax errors contributes NO units, is marked unmeasured, and is reported on every measurement", async () => {
    const onError = vi.fn();
    const broken = `${impl(NAMES_A)}\nconst = ;\n`;
    const first = await duplicateFingerprint("src/a.ts", broken, "a", nativeParse, onError);
    expect(first.units).toEqual([]);
    expect(first.parseErrors).toBeGreaterThan(0);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String((onError.mock.calls[0]![0] as Error).message)).toContain("src/a.ts");
    await duplicateFingerprint("src/a.ts", broken, "a", nativeParse, onError);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("a clean file carries no parseErrors marker", async () => {
    expect((await duplicateFingerprint("src/a.ts", impl(NAMES_A), "a", nativeParse)).parseErrors).toBeUndefined();
  });

  it("parses nothing for a file with no units, and never calls onError for a clean file", async () => {
    const parse = vi.fn(nativeParse);
    const onError = vi.fn();
    expect((await duplicateFingerprint("src/x.ts", "export const k = 1;\n", "h", parse, onError)).units).toEqual([]);
    expect(parse).not.toHaveBeenCalled();
    await duplicateFingerprint("src/a.ts", impl(NAMES_A), "h", parse, onError);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("regression: a parse port that throws fails the fingerprint (it is never read as an empty file)", async () => {
    const parse = () => { throw new Error("binding missing"); };
    await expect(duplicateFingerprint("src/a.ts", impl(NAMES_A), "h", parse)).rejects.toThrow("binding missing");
  });
});
