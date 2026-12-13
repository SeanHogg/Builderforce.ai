import { describe, expect, it } from "vitest";
import { bracketKinds } from "./bracketKinds.js";
import { scanJsx } from "./jsxScan.js";
import { normalizeSnippet as normalizeTokens } from "./testParse.js";
import { rawTokens, type BraceKind } from "./tokens.js";

/** The kinds of every `{` of `src`, in order. */
const kindsOf = (src: string): BraceKind[] => {
  const raws = rawTokens(src);
  return bracketKinds(raws, scanJsx(raws).container).own.filter((k): k is BraceKind => k !== undefined);
};

describe("bracketKinds", () => {
  it("regression: a `{` after `)`, `=>`, `{`, `}`, `;`, else/try/finally/do or the unit start is a block", () => {
    expect(kindsOf("if (a) { f(); } else { g(); }")).toEqual(["blk", "blk"]);
    expect(kindsOf("for (;;) { } while (a) { } switch (a) { } try { } catch (e) { } finally { }")).toEqual(["blk", "blk", "blk", "blk", "blk", "blk"]);
    expect(kindsOf("const f = () => { return 1; }; do { } while (a);")).toEqual(["blk", "blk"]);
    expect(kindsOf("{ { } }; { }")).toEqual(["blk", "blk", "blk"]);
  });

  it("regression: a `{` after a return type annotation is a block", () => {
    expect(kindsOf("function f(): Promise<T> { return g(); }")).toEqual(["blk"]);
    expect(kindsOf("function f(): T[] { }")).toEqual(["blk"]);
    expect(kindsOf("function f(): string { }")).toEqual(["blk"]);
  });

  it("regression: a `{` after `case X:`, `default:` or a label is a block", () => {
    expect(kindsOf("switch (k) { case 1: { } default: { } }")).toEqual(["blk", "blk", "blk"]);
    expect(kindsOf("{ L: { break L; } }")).toEqual(["blk", "blk"]);
  });

  it("regression: a `{` after an operator, keyword or `:` in a value position is an object", () => {
    for (const before of ["o ??", "o ||", "o &&", "return", "yield", "await", "throw", "x in", "x ===", "!", "typeof", "x as", "x satisfies", "keyof", "= ", "(", ",", "[", "...", "c ?"]) {
      expect(kindsOf(`{ ${before} { a } }`)[1], before).toBe("obj");
    }
    expect(kindsOf("{ return { k: { a } }; }")).toEqual(["blk", "obj", "obj"]);
    expect(kindsOf("const o: Array<{ id: string }> = [];")).toEqual(["obj"]);
    expect(kindsOf("export default { a };")).toEqual(["obj"]);
  });

  it("regression: class, interface, enum and type-alias bodies get their own kinds", () => {
    expect(kindsOf("class A implements B, C { m() { } }")).toEqual(["cls", "blk"]);
    expect(kindsOf("interface I extends J { }")).toEqual(["decl"]);
    expect(kindsOf("enum E { A }")).toEqual(["decl"]);
    expect(kindsOf("type X = { a: 1 }")).toEqual(["decl"]);
    expect(kindsOf("const c = class { };")).toEqual(["cls"]);
  });

  it("regression: header angle depth keeps `extends B<{ x: T }>` a type literal and the body the class", () => {
    expect(kindsOf("class C extends B<{ x: T }> { m() { } }")).toEqual(["obj", "cls", "blk"]);
    expect(kindsOf("interface I extends F<{ x: T }> { a?: number }")).toEqual(["obj", "decl"]);
    expect(kindsOf("type X<T = {}> = { a?: T }")).toEqual(["obj", "decl"]);
  });

  it("regression: `{{` inside a JSX container is an object and the container is jsx", () => {
    expect(kindsOf("return <A s={{ a: 1 }} />;")).toEqual(["jsx", "obj"]);
    expect(kindsOf("return <p>{() => { f(); }}</p>;")).toEqual(["jsx", "blk"]);
  });

  it("reports the enclosing level of every token", () => {
    const raws = rawTokens("class A { m(a) { return { k: a }; } }");
    const { within } = bracketKinds(raws, scanJsx(raws).container);
    const at = (t: string) => within[raws.indexOf(t)];
    expect(at("m")).toBe("cls");
    expect(at("a")).toBe("par");
    expect(at("return")).toBe("blk");
    expect(at("k")).toBe("obj");
    expect(within[0]).toBe("top");
  });

  it("regression: a ternary arm after a case colon is an object, so its method name stays literal", () => {
    const a = "switch (k) { case 1: return c ? null : { foo() {} }; }";
    const b = "switch (k) { case 1: return c ? null : { bar() {} }; }";
    expect(normalizeTokens(a)).not.toEqual(normalizeTokens(b));
    expect(kindsOf(a)).toEqual(["blk", "obj", "blk"]);
    expect(kindsOf("switch (k) { case 1: { f(); } }")).toEqual(["blk", "blk"]);
  });
});
