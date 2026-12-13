import { describe, expect, it } from "vitest";
import { fnv1a32 } from "../hash/fnv.js";
import { hash64, mix32 } from "./hash.js";
import { paramCount } from "./arity.js";
import { bagSignature, bandKeys, distinctShingles, estimateJaccard, minhashSignature, SIGNATURE_SIZE } from "./minhash.js";
import { makeGroup } from "./makeGroup.js";
import { isNested } from "./near.js";
import { suppressNested } from "./nesting.js";
import { identifierClassTokens, identifierNames } from "./normalize.js";
// The token-level tests feed snippets; their identifier roles come from the snippet's own oxc AST (testParse.ts).
import { nearSnippet as nearTokens, normalizeSnippet as normalizeTokens } from "./testParse.js";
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

  it("regression: keeps member names and object-literal keys literal; only free identifiers get placeholders", () => {
    expect(normalizeTokens("const t = { k: w.x, j: w?.y };")).toEqual(
      ["const", "$0", "=", "{", "k", ":", "$1", ".", "x", ",", "j", ":", "$1", "?.", "y", "}", ";"],
    );
  });

  it("regression: a local sharing its name with a member is a separate token from that member", () => {
    expect(normalizeTokens("const count = row.count;")).toEqual(["const", "$0", "=", "$1", ".", "count", ";"]);
    expect(normalizeTokens("const count = row.count;")).toEqual(normalizeTokens("const total = row.count;"));
  });

  it("regression: a typed class field `foo: T` is a declaration, so every field is a placeholder and a renamed one stays equal", () => {
    expect(normalizeTokens("class A { foo: number; bar: string }")).toEqual(
      ["class", "$0", "{", "$1", ":", "number", ";", "$2", ":", "string", "}"],
    );
    expect(nearTokens("class A { foo: number; bar: string }")).toEqual(
      ["class", "ID", "{", "ID", ":", "number", ";", "ID", ":", "string", "}"],
    );
    expect(normalizeTokens("class A { foo: number; bar: string }")).toEqual(normalizeTokens("class A { x: number; y: string }"));
  });

  it("regression: a shorthand destructure keeps the property name: `{count}` and `{total}` read different fields, so they differ", () => {
    expect(normalizeTokens("const { count } = row;")).toEqual(["const", "{", "count", "}", "=", "$0", ";"]);
    expect(normalizeTokens("const { count } = row;")).not.toEqual(normalizeTokens("const { total } = row;"));
  });

  it("does not take a typed parameter for an object key", () => {
    expect(normalizeTokens("f(a: number)")).toEqual(["$0", "(", "$1", ":", "number", ")"]);
  });

  const distinctBoth = (a: string, b: string): void => {
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
    expect(nearTokens(a)).not.toEqual(nearTokens(b));
  };

  it("regression: `as const` does not open a declaration list, so later object keys stay literal", () => {
    distinctBoth("{ kind: 'x' as const, value: v }", "{ kind: 'x' as const, other: v }");
  });

  it("regression: a key named `let` does not open a declaration list", () => {
    distinctBoth("{ let: 1, b: 2 }", "{ let: 1, c: 2 }");
  });

  it("regression: a member named `var` does not open a declaration list", () => {
    distinctBoth("{ a: o.var, b: 2 }", "{ a: o.var, c: 2 }");
  });

  it("regression: swapped label targets after `}` are distinct streams", () => {
    distinctBoth(
      "function f(){ g(); } L1: for(;;) L2: for(;;) { break L1; }",
      "function f(){ g(); } L2: for(;;) L1: for(;;) { break L1; }",
    );
  });

  it("regression: a label defined after `}` differs from a different label name used in the break", () => {
    distinctBoth(
      "{ if (x) { y(); } outer: for (;;) { break outer; } }",
      "{ if (x) { y(); } outer: for (;;) { break other; } }",
    );
  });

  it("a real declaration list with a typed second declarator still normalizes as a renamed copy", () => {
    expect(normalizeTokens("const a = 1, b: number = 2; return b;")).toEqual(
      normalizeTokens("const p = 1, q: number = 2; return q;"),
    );
    expect(nearTokens("const a = 1, b: number = 2; return b;")).toEqual(
      nearTokens("const p = 1, q: number = 2; return q;"),
    );
  });

  it("`as const` on a renamed local still normalizes as a renamed copy", () => {
    expect(normalizeTokens("const x = { k: a as const, m: 1 }")).toEqual(
      normalizeTokens("const x = { k: z as const, m: 1 }"),
    );
    expect(nearTokens("const x = { k: a as const, m: 1 }")).toEqual(
      nearTokens("const x = { k: z as const, m: 1 }"),
    );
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

describe("normalizeTokens label references and declarator lists", () => {
  it("regression: break outer vs break inner are not equal", () => {
    const a = "{ outer: for(;;){ inner: for(;;){ break outer; } } }";
    const b = "{ outer: for(;;){ inner: for(;;){ break inner; } } }";
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
    expect(nearTokens(a)).not.toEqual(nearTokens(b));
  });

  it("regression: break lbl vs break other are not equal", () => {
    const a = "{ g(); lbl: for(;;){ break lbl; } }";
    const b = "{ g(); lbl: for(;;){ break other; } }";
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
  });

  it("regression: a typed second declarator is a variable, not an object key", () => {
    expect(normalizeTokens("let a = 1, b: number = 2; return b;")).not.toEqual(
      normalizeTokens("let a = 1, b: number = 2; return c;"),
    );
  });

  it("regression: keys of an object literal inside a declarator stay literal", () => {
    expect(normalizeTokens("const x = { a: 1, b: 2 }")).not.toEqual(normalizeTokens("const x = { a: 1, c: 2 }"));
  });

  it("regression: copies differing only in local variable names still normalize equal", () => {
    expect(normalizeTokens("let a = 1, b: number = 2; return b;")).toEqual(
      normalizeTokens("let p = 1, q: number = 2; return q;"),
    );
    expect(normalizeTokens("const a = f(1); return a;")).toEqual(normalizeTokens("const z = f(1); return z;"));
  });

  const distinct = (a: string, b: string) => {
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
    expect(nearTokens(a)).not.toEqual(nearTokens(b));
    expect(nearTokens(a).length).toBe(normalizeTokens(a).length);
  };

  it("regression: a `<T, const U>` type parameter does not turn later keys into placeholders", () => {
    distinct("{ g({ m<T, const U>(x: U) { return x; }, b: 1 }); }", "{ g({ m<T, const U>(x: U) { return x; }, z: 1 }); }");
    distinct("{ g({ f: function <T, const U>(x: U) { return x; }, b: 1 }); }", "{ g({ f: function <T, const U>(x: U) { return x; }, z: 1 }); }");
    distinct("{ g({ f: <T, const U>(x: U) => x, b: 1 }); }", "{ g({ f: <T, const U>(x: U) => x, z: 1 }); }");
    distinct("interface I { m<T, const U>(x: U): U, b: number }", "interface I { m<T, const U>(x: U): U, z: number }");
    distinct("type T0 = { m<A, const B>(x: B): B, b: number }", "type T0 = { m<A, const B>(x: B): B, z: number }");
  });

  it("regression: a shorthand property in a returned object literal is its key", () => {
    distinct("{ const a = 1; return { a }; }", "{ const b = 1; return { b }; }");
  });

  it("regression: a shorthand destructured name is its key", () => {
    distinct("{ const { a } = o; f(a); }", "{ const { b } = o; f(b); }");
  });

  it("regression: an optional member name is literal", () => {
    distinct("interface I { a?: string; b: number }", "interface I { z?: string; b: number }");
  });

  it("regression: a member after a modifier is literal", () => {
    distinct("interface I { readonly a: string }", "interface I { readonly z: string }");
  });

  it("regression: newline-separated interface members are literal", () => {
    distinct("interface I { a: string\n b: number }", "interface I { a: string\n z: number }");
  });

  const same = (a: string, b: string) => {
    expect(normalizeTokens(a)).toEqual(normalizeTokens(b));
    expect(nearTokens(a)).toEqual(nearTokens(b));
    expect(nearTokens(a).length).toBe(normalizeTokens(a).length);
  };

  it("regression: a class field with an initializer is a declaration, so a renamed one stays equal", () => {
    same("class A { a = 1; }", "class A { z = 1; }");
  });

  it("regression: a class method name is a declaration, so a renamed one stays equal", () => {
    same("class A { foo() { return 1; } }", "class A { bar() { return 1; } }");
  });

  it("regression: a class getter name is a declaration, so a renamed one stays equal", () => {
    same("class A { get foo() { return 1; } }", "class A { get bar() { return 1; } }");
  });

  it("regression: renamed class members stay equal (decorated, parameter property, static block, no semicolon)", () => {
    same("class C { @dec() foo = 1; }", "class C { @dec() bar = 1; }");
    same("class C { constructor(private a: T) {} }", "class C { constructor(private b: T) {} }");
    same("class C { static { init(); } foo = 1; }", "class C { static { init(); } bar = 1; }");
    same("class C { a = 1\n foo = 2 }", "class C { a = 1\n bar = 2 }");
    same("export default class { foo() {} }", "export default class { bar() {} }");
  });

  it("regression: an enum member name is literal", () => {
    distinct("enum E { A = 1, B = 2 }", "enum E { A = 1, C = 2 }");
  });

  it("regression: a JSX attribute name is literal", () => {
    distinct("{ return <div className={c} />; }", "{ return <div id={c} />; }");
  });

  it("regression: a JSX tag name is literal", () => {
    distinct("{ return <div>{c}</div>; }", "{ return <span>{c}</span>; }");
  });

  it("regression: swapped case constants are not equal", () => {
    distinct("switch (k) { case A: f(); break; case B: g(); }", "switch (k) { case B: f(); break; case A: g(); }");
  });

  it("regression: renamed locals and params still match when options members are literal", () => {
    const a = "function f(db: Db, opts: { limit?: number }) { const limit = opts.limit ?? 5; return db.q(limit); }";
    const b = "function f(conn: Db, o: { limit?: number }) { const max = o.limit ?? 5; return conn.q(max); }";
    expect(normalizeTokens(a)).toEqual(normalizeTokens(b));
    expect(nearTokens(a)).toEqual(nearTokens(b));
    expect(normalizeTokens("function f(a: T, b: U) { const c = a + b; return c; }")).toEqual(
      normalizeTokens("function f(x: T, y: U) { const z = x + y; return z; }"),
    );
    expect(normalizeTokens("let a = 1, b: number = 2; return b;")).toEqual(normalizeTokens("let p = 1, q: number = 2; return q;"));
  });

  it("regression: a `{` after an expression operator is an object, not a block", () => {
    const opener = (before: string, wrap = "") =>
      distinct(`{ const a = 1; ${before} { a } ${wrap}; }`, `{ const b = 1; ${before} { b } ${wrap}; }`);
    opener("return o ??");
    opener("return o ||");
    opener("return o &&");
    opener("throw");
    distinct("function* g() { const a = 1; yield { a }; }", "function* g() { const b = 1; yield { b }; }");
    distinct("async function g() { const a = 1; await { a }; }", "async function g() { const b = 1; await { b }; }");
    distinct("{ const o = x as { a?: T }; }", "{ const o = x as { b?: T }; }");
    distinct("{ const o = x satisfies { a?: T }; }", "{ const o = x satisfies { b?: T }; }");
    distinct("{ const o: Array<{ id: string; a?: T }> = []; }", "{ const o: Array<{ id: string; b?: T }> = []; }");
  });

  it("regression: a nested element in a JSX attribute does not end the outer tag", () => {
    distinct("{ return <A icon={<I />} label={t} />; }", "{ return <A icon={<I />} title={t} />; }");
  });

  it("regression: a member or namespaced JSX tag name is literal", () => {
    distinct("{ return <Ctx.Provider value={v}>{c}</Ctx.Provider>; }", "{ return <Ctx.Consumer value={v}>{c}</Ctx.Consumer>; }");
    distinct("{ return <svg:rect id={x} />; }", "{ return <svg:path id={x} />; }");
  });

  it("regression: a JSX spread attribute first does not end the tag", () => {
    distinct("{ return <div {...p} className={x} />; }", "{ return <div {...p} id={x} />; }");
  });

  it("regression: a JSX tag after text opens a tag and the text is literal", () => {
    distinct("{ return <p>Save <b>now</b></p>; }", "{ return <p>Save <i>now</i></p>; }");
    distinct("{ return <p>Save</p>; }", "{ return <p>Cancel</p>; }");
    same("{ return <p>{() => { const a = 1; return a; }}</p>; }", "{ return <p>{() => { const z = 1; return z; }}</p>; }");
  });

  it("regression: `extends B<{ x: T }>` is a type literal and the class body follows it", () => {
    same("class C extends B<{ x: T }> { foo() { return 1; } }", "class C extends B<{ x: T }> { bar() { return 1; } }");
    distinct("class C extends B<{ x: T }> { m() { return { a: 1 }; } }", "class C extends B<{ y: T }> { m() { return { a: 1 }; } }");
    distinct("class C extends B { m() { return { a: 1 }; } }", "class C extends B { m() { return { b: 1 }; } }");
  });

  it("regression: renamed locals in a `case X: {` / label block still match", () => {
    same("switch (k) { case 1: { let x = 1; x = 2; f(x); break; } }", "switch (k) { case 1: { let y = 1; y = 2; f(y); break; } }");
    same("{ L: { let x = 1; x = 2; f(x); break L; } }", "{ L: { let y = 1; y = 2; f(y); break L; } }");
    same("switch (k) { default: { let x = 1; f(x); } }", "switch (k) { default: { let y = 1; f(y); } }");
  });

  it("regression: `w * h` is a multiplication, not a generator marker, so renamed locals match", () => {
    same("{ const w = 1, h = 2; return { area: w * h }; }", "{ const x = 1, y = 2; return { area: x * y }; }");
    distinct("{ return { *foo() {} }; }", "{ return { *bar() {} }; }");
  });

  it("regression: realistic renamed copies stay equal", () => {
    same(
      "async function load(db: Db, id: string) { const row = await db.get(id); if (!row) { throw new Error(id); } const out = { id: row.id, name: row.name }; return out; }",
      "async function load(conn: Db, key: string) { const rec = await conn.get(key); if (!rec) { throw new Error(key); } const res = { id: rec.id, name: rec.name }; return res; }",
    );
    same(
      "function r(s, a) { switch (a.type) { case 'add': { const next = [...s, a.item]; log(next); return next; } default: return s; } }",
      "function r(st, ac) { switch (ac.type) { case 'add': { const n2 = [...st, ac.item]; log(n2); return n2; } default: return st; } }",
    );
  });
});
