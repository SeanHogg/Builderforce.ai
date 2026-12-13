import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";
import { identifierRoles } from "./identifierRoles.js";
import { identifierClassTokens, normalizeTokens } from "./normalize.js";
import { normalizeSnippet, sourceRoles } from "./testParse.js";

const WORD = /^[#\p{ID_Start}_$][\p{ID_Continue}$]*/u;

/** The identifier names at `offsets`, in source order. */
const namesAt = (source: string, offsets: ReadonlySet<number>): string[] =>
  [...offsets].sort((a, b) => a - b).map((offset) => WORD.exec(source.slice(offset))![0]);

/** The literal and binding identifier names of `source` (parsed as `path`), each in source order. */
function rolesOf(source: string, path = "x.ts"): { literal: string[]; binding: string[] } {
  const roles = sourceRoles(path, source);
  return { literal: namesAt(source, roles.literal), binding: namesAt(source, roles.binding) };
}

const slices = (source: string, ranges: ReadonlyArray<readonly [number, number]>): string[] => ranges.map(([s, e]) => source.slice(s, e));

describe("identifierRoles: member and object names", () => {
  it("a member name after `.` or `?.` is literal and its object is a binding", () => {
    expect(rolesOf("a.b?.c;")).toEqual({ literal: ["b", "c"], binding: ["a"] });
  });

  it("a computed member is an expression: both sides are bindings", () => {
    expect(rolesOf("a[b];")).toEqual({ literal: [], binding: ["a", "b"] });
  });

  it("an object key, a method key and a shorthand are literal; a computed key and a value are bindings", () => {
    expect(rolesOf("const o = { k: v, m() {}, [c]: 1, s };")).toEqual({ literal: ["k", "m", "s"], binding: ["o", "v", "c"] });
  });

  it("a destructured property name is literal, its renamed local is a binding, a shorthand stays literal", () => {
    expect(rolesOf("const { count } = row;")).toEqual({ literal: ["count"], binding: ["row"] });
    expect(rolesOf("const { a: b } = row;")).toEqual({ literal: ["a"], binding: ["b", "row"] });
    expect(rolesOf("const { a = 1 } = row;")).toEqual({ literal: ["a"], binding: ["row"] });
  });

  it("a private name after `.` is literal", () => {
    expect(rolesOf("class A { #p = 1; m() { return this.#p; } }")).toEqual({ literal: ["#p"], binding: ["A", "#p", "m"] });
  });

  it("works for a plain JavaScript file", () => {
    expect(rolesOf("const o = { a: 1 }; o.a;", "x.js")).toEqual({ literal: ["a", "a"], binding: ["o", "o"] });
  });
});

describe("identifierRoles: TypeScript declarations", () => {
  it("interface, type-literal and enum member names are literal; the declaration name is a binding", () => {
    expect(rolesOf("interface I { a: string; m(): void }")).toEqual({ literal: ["a", "m"], binding: ["I"] });
    expect(rolesOf("type T = { x: number };")).toEqual({ literal: ["x"], binding: ["T"] });
    expect(rolesOf("enum E { A = 1, B }")).toEqual({ literal: ["A", "B"], binding: ["E"] });
  });

  it("the right side of a qualified type name is literal, the left is a binding", () => {
    expect(rolesOf("let v: A.B;")).toEqual({ literal: ["B"], binding: ["v", "A"] });
  });

  it("class-body members (typed fields, methods, getters, constructor parameter properties) and their types are bindings", () => {
    const source = "class C { foo: T = 1; bar() {} get baz() { return 1; } constructor(private p: U) {} }";
    expect(rolesOf(source).binding).toEqual(["C", "foo", "T", "bar", "baz", "p", "U"]);
  });

  it("regression: the `constructor` key is LITERAL (the language's name, not the author's)", () => {
    expect(rolesOf("class C { constructor(private p: U) {} }")).toEqual({ literal: ["constructor"], binding: ["C", "p", "U"] });
    // a method that merely has a similar name is still a declaration
    expect(rolesOf("class C { constructors() {} }")).toEqual({ literal: [], binding: ["C", "constructors"] });
  });

  it("`as const`, `import.meta`, `new.target`, a `this` parameter and `undefined` are syntax, not bindings", () => {
    expect(rolesOf("const t = x as const;")).toEqual({ literal: [], binding: ["t", "x"] });
    expect(rolesOf("const u = import.meta.url;")).toEqual({ literal: ["meta", "url"], binding: ["u"] });
    expect(rolesOf("function f(this: Foo) { return new.target; }")).toEqual({ literal: ["target"], binding: ["f", "Foo"] });
    expect(rolesOf("const v = undefined;")).toEqual({ literal: [], binding: ["v"] });
  });

  it("regression: every name of an `import('x').A.B` type qualifier is literal, like `A.B`", () => {
    expect(rolesOf("let a: import('x').A.B;")).toEqual({ literal: ["A", "B"], binding: ["a"] });
    expect(rolesOf("let c: typeof import('x').Foo;")).toEqual({ literal: ["Foo"], binding: ["c"] });
    expect(rolesOf("let d: A.B;")).toEqual({ literal: ["B"], binding: ["d", "A"] });
  });

  it("a local named `type`, `get` or `set` is a binding", () => {
    expect(rolesOf("function f(type, get, set) { return type; }").binding).toEqual(["f", "type", "get", "set", "type"]);
  });
});

describe("identifierRoles: JSX, labels and case constants", () => {
  it("a JSX tag and attribute name are literal; an expression in an attribute is a binding", () => {
    expect(rolesOf("const e = <div className={c} />;", "x.tsx")).toEqual({ literal: ["div", "className"], binding: ["e", "c"] });
  });

  it("a member and a namespaced JSX tag are literal on both sides", () => {
    expect(rolesOf("const a = <A.B />; const b = <svg:rect />;", "x.tsx")).toEqual({ literal: ["A", "B", "svg", "rect"], binding: ["a", "b"] });
  });

  it("a label, a `break` and a `continue` target are literal", () => {
    expect(rolesOf("outer: for (;;) { break outer; continue outer; }")).toEqual({ literal: ["outer", "outer", "outer"], binding: [] });
  });

  it("a `case` constant (its leftmost name) is literal, the switch subject is a binding", () => {
    expect(rolesOf("switch (k) { case A: break; case B.c: break; }")).toEqual({ literal: ["A", "B", "c"], binding: ["k"] });
  });

  it("no offset is both literal and binding", () => {
    const source = "const { a, b: c } = o; switch (a) { case a: break; } const x = { a };";
    const roles = sourceRoles("x.ts", source);
    expect([...roles.literal].filter((offset) => roles.binding.has(offset))).toEqual([]);
  });
});

describe("identifierRoles: masked ranges", () => {
  const SOURCE = 'const s = "a" + `b${c}d`; // note\n/* blk */ const r = /x+/g;';

  it("masks string literals, regex literals and template QUASIS (not the template's expressions)", () => {
    const roles = sourceRoles("x.ts", SOURCE);
    expect(slices(SOURCE, roles.masked)).toEqual(['"a"', "`b${", "}d`", "/x+/g"]);
    expect(namesAt(SOURCE, roles.binding)).toEqual(["s", "c", "r"]);
  });

  it("lists comments apart, so they vanish rather than become a string", () => {
    expect(slices(SOURCE, sourceRoles("x.ts", SOURCE).comments)).toEqual(["// note", "/* blk */"]);
  });

  it("masks only the quasis of a nested template", () => {
    const source = "const s = `a${`b${c}d`}e`;";
    expect(slices(source, sourceRoles("x.ts", source).masked)).toEqual(["`a${", "`b${", "}d`", "}e`"]);
  });

  it("clamps its ranges to the source", () => {
    const result = { program: undefined, comments: [{ start: -4, end: 99 }], errors: [] };
    expect(identifierRoles(result, "abc").comments).toEqual([[0, 3]]);
  });

  it("regression: a fatal parse error yields an EMPTY program and so no roles (why a file with errors is never measured)", () => {
    const source = "const ok = 1; f(a: number)";
    const result = parseSync("x.ts", source);
    expect(result.errors.length).toBeGreaterThan(0);
    const roles = identifierRoles(result, source);
    expect(roles.binding.size).toBe(0);
    expect(roles.literal.size).toBe(0);
  });
});

describe("regression: the markup, bracket and generator cases the token heuristics had to special-case", () => {
  const distinct = (a: string, b: string): void => expect(normalizeSnippet(a)).not.toEqual(normalizeSnippet(b));

  it("text with parentheses inside an element is not a generic arrow: `<p>(Hello)</p>` is markup", () => {
    expect(rolesOf("function g() { return <p>(Hello)</p>; }", "x.tsx").literal).toEqual(["p", "p"]);
    expect(rolesOf("function g() { return <p>(Hello) <a href={u}/></p>; }", "x.tsx").literal).toEqual(["p", "a", "href", "p"]);
    distinct("return <p>(Hello) <a href={u}/></p>;", "return <p>(Hello) <a src={u}/></p>;");
  });

  it("a generic arrow or a comparison is not an element", () => {
    expect(rolesOf("const f = <T,>(x: T) => x;", "x.tsx").literal).toEqual([]);
    expect(rolesOf("const f = <T extends K>(x: T) => x;", "x.tsx").literal).toEqual([]);
    expect(rolesOf("function g(a, b) { return a < b; }", "x.tsx").literal).toEqual([]);
  });

  it("an element after yield, await, throw, else, default or case is markup: its tag and attribute names are kept", () => {
    const forms: Array<[string, string]> = [
      ["yield ", ";"], ["await ", ";"], ["throw ", ";"], ["if (c) f(); else ", ";"], ["switch (k) { default: ", "; }"], ["switch (k) { case ", ": break; }"],
    ];
    for (const [before, after] of forms) {
      distinct(`${before}<A x/>${after}`, `${before}<B x/>${after}`);
      distinct(`${before}<A x/>${after}`, `${before}<A y/>${after}`);
    }
  });

  it("a method in a ternary arm after a case colon is an object member: its name is kept", () => {
    distinct("switch (k) { case 1: return c ? null : { foo() {} }; }", "switch (k) { case 1: return c ? null : { bar() {} }; }");
    expect(rolesOf("function g() { switch (k) { case 1: { f(); } } }").literal).toEqual([]);
  });

  it("a generator method name is kept, `w * h` is a multiplication", () => {
    expect(rolesOf("const o = { *g() {}, async *h() {} };")).toEqual({ literal: ["g", "h"], binding: ["o"] });
    expect(rolesOf("const x = w * h;")).toEqual({ literal: [], binding: ["x", "w", "h"] });
  });

  it("a label is kept at its definition and at break / continue, and only there", () => {
    expect(rolesOf("function g() { outer: for (const i of xs) { break outer; } }")).toEqual({ literal: ["outer", "outer"], binding: ["g", "i", "xs"] });
  });
});

describe("regression: roles come from the AST, not the surrounding tokens", () => {
  it("(b) a template's expression keeps its tokens: `${ {a:1} }` is an object, not a blanked string", () => {
    expect(normalizeSnippet("const s = `x${ {a:1} }y`;")).toEqual(["const", "$0", "=", "STR", "{", "a", ":", "NUM", "}", "STR", ";"]);
    expect(normalizeSnippet("const s = `${ {a:1} }`;")).not.toEqual(normalizeSnippet("const s = `${ {b:1} }`;"));
  });

  it("(c) the keys of `<T>{a: 1}` (a type assertion in a .ts file) are literal", () => {
    const source = "const v = <T>{ a: 1 };";
    expect(normalizeTokens(source, sourceRoles("x.ts", source))).toEqual(["const", "$0", "=", "<", "$1", ">", "{", "a", ":", "NUM", "}", ";"]);
    const other = "const v = <T>{ b: 1 };";
    expect(normalizeTokens(other, sourceRoles("x.ts", other))).not.toEqual(normalizeTokens(source, sourceRoles("x.ts", source)));
  });

  it("(d) a source member `.$0` is escaped, so it never equals the placeholder `$0`", () => {
    const stream = normalizeSnippet("const a = b.$0;");
    expect(stream).toEqual(["const", "$0", "=", "$1", ".", "\\$0", ";"]);
    expect(stream[5]).not.toBe("$0");
    expect(identifierClassTokens(stream)).toEqual(["const", "ID", "=", "ID", ".", "\\$0", ";"]);
    expect(normalizeSnippet("const a = { $1: a };")).toContain("\\$1");
  });

  it("(e) a local named `type`, `get` or `set` is a placeholder, a real modifier is kept", () => {
    expect(normalizeSnippet("function f(type, get, set) { return type + get + set; }")).toEqual(
      normalizeSnippet("function f(a, b, c) { return a + b + c; }"),
    );
    expect(normalizeSnippet("function f(type, get, set) { return type; }")).not.toContain("type");
    expect(normalizeSnippet("class A { get x() { return 1; } }")).toContain("get");
  });

  it("(f) a nested template is blanked in its quasis only: the inner expression is tokenized", () => {
    expect(normalizeSnippet("const s = `a${`b${c}d`}e`;")).toEqual(["const", "$0", "=", "STR", "STR", "$1", "STR", "STR", ";"]);
  });
});
