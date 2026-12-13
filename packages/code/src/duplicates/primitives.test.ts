import { describe, expect, it } from "vitest";
import { fnv1a32 } from "../hash/fnv.js";
import { hash64, mix32 } from "./hash.js";
import { paramCount } from "./arity.js";
import { bagSignature, bandKeys, distinctShingles, estimateJaccard, minhashSignature, SIGNATURE_SIZE } from "./minhash.js";
import { makeGroup } from "./makeGroup.js";
import { isNested } from "./near.js";
import { suppressNested } from "./nesting.js";
import { identifierClassTokens, identifierNames, nearTokens, normalizeTokens } from "./normalize.js";
import { unitFamily, type CodeUnit } from "./types.js";
import { UnionFind } from "./unionFind.js";

describe("fnv1a32", () => {
  it("matches the FNV-1a reference values and honours a seed", () => {
    expect(fnv1a32("")).toBe(2166136261);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("a", 1)).not.toBe(fnv1a32("a"));
  });
});

describe("hash", () => {
  it("is deterministic and spreads", () => {
    expect(fnv1a32("abc")).toBe(fnv1a32("abc"));
    expect(fnv1a32("abc")).not.toBe(fnv1a32("abd"));
    expect(hash64("abc")).toMatch(/^[0-9a-f]{16}$/);
    expect(hash64("abc")).toBe(hash64("abc"));
    expect(mix32(7, 1)).not.toBe(mix32(7, 2));
  });
});

describe("normalizeTokens", () => {
  it("replaces identifiers by position and literals by type, keeping keywords and operators", () => {
    expect(normalizeTokens('const a = "  " + 12;')).toEqual(["const", "$0", "=", "STR", "+", "NUM", ";"]);
  });

  it("gives a renamed copy the same stream", () => {
    expect(normalizeTokens("return foo(bar) + foo(baz);")).toEqual(normalizeTokens("return x(y) + x(z);"));
  });

  it("keeps call shape: a different shape is a different stream", () => {
    expect(normalizeTokens("a(b)")).not.toEqual(normalizeTokens("a.b"));
  });
});

describe("identifierClassTokens", () => {
  it("collapses every positional placeholder to ID and keeps everything else", () => {
    expect(identifierClassTokens(normalizeTokens('const a = f(b, "s") + 1;'))).toEqual(
      ["const", "ID", "=", "ID", "(", "ID", ",", "STR", ")", "+", "NUM", ";"],
    );
  });
});

describe("nearTokens", () => {
  it("collapses free identifiers but keeps member names and object-literal keys literal", () => {
    expect(nearTokens("const t = { k: w.x, j: w.y };")).toEqual(
      ["const", "ID", "=", "{", "k", ":", "ID", ".", "x", ",", "j", ":", "ID", ".", "y", "}", ";"],
    );
  });

  it("does not take a typed parameter for an object key", () => {
    expect(nearTokens("f(a: number, b: string)")).toEqual(["ID", "(", "ID", ":", "number", ",", "ID", ":", "string", ")"]);
  });

  it("has the same length as the normalized stream", () => {
    const src = "return { a: x.y(z, 1), b: `t` };";
    expect(nearTokens(src)).toHaveLength(normalizeTokens(src).length);
  });
});

describe("identifierNames and bagSignature", () => {
  it("lists distinct non-keyword names and gives equal bags equal signatures", () => {
    expect(identifierNames("const a = b.c + a; return a;")).toEqual(["a", "b", "c"]);
    expect(bagSignature(["a", "b"])).toEqual(bagSignature(["a", "b"]));
    expect(bagSignature(["a", "b"])).not.toEqual(bagSignature(["x", "y"]));
  });

  it("counts distinct shingles", () => {
    expect(distinctShingles(["a", "a", "a", "a", "a", "a", "a"])).toBe(1);
    expect(distinctShingles(["a", "b", "c", "d", "e", "f"])).toBe(2);
  });
});

describe("paramCount", () => {
  it("counts top-level parameters, ignoring nested commas and generics", () => {
    expect(paramCount("export function f(a: number, b: Map<string, number>, { c, d }: P): void {", "function")).toBe(3);
    expect(paramCount("function g() {", "function")).toBe(0);
    expect(paramCount("const h = x => x + 1;", "arrow")).toBe(1);
    expect(paramCount("const k = (a, b,) => a;", "arrow")).toBe(2);
    expect(paramCount("class C {}", "class")).toBeUndefined();
  });
});

describe("unitFamily", () => {
  it("splits a class from every callable kind", () => {
    expect(unitFamily("class")).toBe("class");
    expect(["function", "method", "component", "arrow"].map((k) => unitFamily(k as CodeUnit["kind"]))).toEqual(
      ["callable", "callable", "callable", "callable"],
    );
  });
});

describe("minhash", () => {
  const tokens = (n: number, salt = ""): string[] => Array.from({ length: n }, (_, i) => `t${(i * 7 + salt.length) % 23}${i % 5}`);

  it("is deterministic with a fixed-length signature", () => {
    const sig = minhashSignature(tokens(60));
    expect(sig).toHaveLength(SIGNATURE_SIZE);
    expect(minhashSignature(tokens(60))).toEqual(sig);
  });

  it("estimates 1 for identical streams and less for different ones", () => {
    const a = minhashSignature(tokens(80));
    expect(estimateJaccard(a, a)).toBe(1);
    const b = minhashSignature(Array.from({ length: 80 }, (_, i) => `u${i}`));
    expect(estimateJaccard(a, b)).toBeLessThan(0.3);
  });

  it("gives identical signatures the same band keys", () => {
    const a = minhashSignature(tokens(60));
    expect(bandKeys(a)).toEqual(bandKeys([...a]));
    expect(bandKeys(a)).toHaveLength(SIGNATURE_SIZE / 4);
  });
});

describe("UnionFind", () => {
  it("merges sets with the lowest index as root", () => {
    const sets = new UnionFind(5);
    sets.union(3, 1);
    sets.union(4, 3);
    expect(sets.find(4)).toBe(1);
    expect(sets.find(0)).toBe(0);
  });
});

const unit = (path: string, startLine: number, endLine: number): CodeUnit => ({
  path, name: "x", kind: "function", exported: false, startLine, endLine, tokens: 50, hash: "h", signature: [],
});

describe("makeGroup", () => {
  it("sorts members, names a shared name and counts the duplicated lines", () => {
    const g = makeGroup("exact", "h", [unit("b.ts", 1, 10), unit("a.ts", 5, 9)]);
    expect(g.members.map((m) => m.path)).toEqual(["a.ts", "b.ts"]);
    expect(g).toMatchObject({ id: "exact:h", name: "x", lines: 5 });
  });
});

describe("suppressNested", () => {
  it("drops a group whose members all sit inside the members of another group", () => {
    const outer = makeGroup("exact", "class", [unit("a.ts", 1, 20), unit("b.ts", 1, 20)]);
    const inner = makeGroup("exact", "method", [unit("a.ts", 3, 9), unit("b.ts", 3, 9)]);
    const apart = makeGroup("exact", "apart", [unit("a.ts", 30, 40), unit("c.ts", 3, 9)]);
    expect(suppressNested([outer, inner, apart]).map((g) => g.anchor)).toEqual(["class", "apart"]);
  });
});

describe("isNested", () => {
  it("is true for a unit inside another in the same file only", () => {
    expect(isNested(unit("a.ts", 1, 20), unit("a.ts", 5, 10))).toBe(true);
    expect(isNested(unit("a.ts", 1, 20), unit("b.ts", 5, 10))).toBe(false);
    expect(isNested(unit("a.ts", 1, 10), unit("a.ts", 11, 20))).toBe(false);
  });
});
