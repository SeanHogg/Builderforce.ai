import { describe, expect, it } from "vitest";
import { isDeclarationOnlySource } from "./declarationOnly.js";
import { DEFAULT_EVIDENCE_POLICY, fileIsUnchecked } from "./gates.js";

describe("isDeclarationOnlySource", () => {
  it("accepts a barrel of re-exports", () => {
    expect(isDeclarationOnlySource(`// barrel\nexport * from "./a.js";\nexport { b, c } from "./b.js";\nexport type { D } from "./d.js";\n`)).toBe(true);
  });

  it("accepts a type-only module, including multi-line aliases and interfaces", () => {
    const src = `import type { X } from "./x.js";\nexport interface A {\n  a: string;\n}\nexport type U =\n  | "a"\n  | "b";\nexport type B = { n: number };\n`;
    expect(isDeclarationOnlySource(src)).toBe(true);
  });

  it("accepts export lists without `from`, non-exported declarations and multi-line function types", () => {
    expect(isDeclarationOnlySource(`import type { A, B } from "./t.js";\nexport type { A, B };\n`)).toBe(true);
    expect(isDeclarationOnlySource(`type Local = { n: number };\ninterface Other { x: Local }\nexport type { Other };\n`)).toBe(true);
    expect(isDeclarationOnlySource(`export type Handler = (\n  event: string,\n) =>\n  void;\n`)).toBe(true);
  });

  it("regression: a bracket inside a string literal never hides runtime code behind a type alias", () => {
    expect(isDeclarationOnlySource(`export type Open = "{";\nexport function run() { return 1; }\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export type A = ")";\nexport const x = f();\n`)).toBe(false);
    expect(isDeclarationOnlySource("export type T = `[`;\nexport const y = g();\n")).toBe(false);
  });

  it("regression: runtime code on the same line after an interface body is not exempted", () => {
    expect(isDeclarationOnlySource(`export interface A { a: string } export function run() { return 1 }\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export type A = { a: string } export const x = f();\n`)).toBe(false);
    // …while a union continuing after the brace is still one type alias.
    expect(isDeclarationOnlySource(`export type A = { a: string } | { b: number };\n`)).toBe(true);
  });

  it("regression: a line starting with `from` does not continue a type alias into runtime code", () => {
    expect(isDeclarationOnlySource(`export type A = number\nfrom(source).subscribe(run)\n`)).toBe(false);
    // A real multi-line re-export head still continues.
    expect(isDeclarationOnlySource(`export { a, b }\n  from "./x.js";\n`)).toBe(true);
    expect(isDeclarationOnlySource(`export interface A\n  extends B { a: string }\n`)).toBe(true);
  });

  it.each([
    ["a call after an interface body", `export interface A {} run();\n`],
    ["void call", `export interface A {} void run();\n`],
    ["new expression", `export interface A {} new Foo();\n`],
    ["IIFE", `export interface A {} (function () {})();\n`],
    ["assignment", `export interface A {} this.x = 1;\n`],
    ["negated call", `export interface A {} !run();\n`],
    ["delete", `export interface A {} delete g.x;\n`],
    ["tagged template", "export interface A {} tag`x`;\n"],
    ["decorator", `export interface A {} @dec class C {}\n`],
    // An interpolation holding a CALL is not type text: only the interpolation rule rejects it (a pure
    // type alias otherwise), and it is balanced and terminated, so no other rule can.
    ["template interpolation holding a call", "export type A = `${run()}`;\n"],
    ["template interpolation holding an assignment", "export type A = `${x = 1}`;\n"],
    ["interpolation with nested braces", "export type A = `${{a:1}}`;\n"],
    ["`type` used as an identifier (isolated, no import)", `export type A = 1;\ntype instanceof F && type();\n`],
    ["`type` used as an identifier", `import type from "./x.js";\ntype instanceof Function && type();\n`],
    ["indexed access on an interface body", `export interface A {} [0].forEach(run)\n`],
    ["indexed access on a declare interface body", `declare interface A {} [0].forEach(run)\n`],
    ["union operator on an interface body", `export interface A {} | run()\n`],
    // An interface member typed by a template holding a CALL: balanced, terminated, and a pure interface
    // otherwise — only the type-text interpolation rule rejects it.
    ["interface member template holding a call", "export interface I { e: `on${run()}` }\n"],
    ["a bare \\r is a line break: runtime code after it is a new statement", "export type A = 1\rrun();\n"],
    ["U+2028 is a line break", "export type A = 1" + String.fromCharCode(0x2028) + "run();\n"],
    ["U+2029 is a line break", "export type A = 1" + String.fromCharCode(0x2029) + "run();\n"],
    ["a line comment ends at \\r, so the code after it is not swallowed", "export type A = 1; // c\rrun();\n"],
    ["a line starting with `.5` is runtime, not a continuation (interface)", `export interface I {}\n.5.toFixed(run());\n`],
    ["a line starting with `.5` is runtime, not a continuation (alias)", `export type A = 1\n.5.toFixed(run())\n`],
    ["a line starting with `.5` is runtime, not a continuation (generic alias)", `export type A = B<C>\n.5.toFixed(run())\n`],
    ["a line starting with `.` member access after an interface", `export interface I {}\n.foo(run());\n`],
    ["a line starting with `=` after an interface", `export interface I {}\n= run();\n`],
    ["a line starting with `|` after an interface", `export interface I {}\n| run();\n`],
  ])("regression: runtime code is never exempted — %s", (_name, source) => {
    expect(isDeclarationOnlySource(source)).toBe(false);
  });

  it.each([
    ["type alias followed by runtime code on the next line", `export type R = Record<string, { a: string }>\nrun()\n`],
    ["multi-line generic alias followed by runtime code", `export type M = Record<string, {\n  a: 1;\n}>;\nrun();\n`],
  ])("guard: %s stays refused", (_name, source) => {
    expect(isDeclarationOnlySource(source)).toBe(false);
  });

  it("regression: a default import NAMED `type` is a value import, not declaration-only", () => {
    expect(isDeclarationOnlySource(`import type from "./x.js";\nexport type { A } from "./a.js";\n`)).toBe(false);
  });

  it.each([
    ["Record of an object type", `export type R = Record<string, { a: string }>;\n`],
    ["Promise of an object type", `export type P = Promise<{ ok: true }>;\n`],
    ["generic constraint with an object type", `export type Box<T extends { id: string }> = T;\n`],
    ["generic default of an empty object", `type D<T = {}> = T;\n`],
    ["conditional type with an object type", `type C<T> = T extends { a: 1 } ? A : B;\n`],
    ["multi-line generic object", `export type M = Record<string, {\n  a: 1;\n}>;\n`],
    ["template literal type, string", "export type E = `on${string}`;\n"],
    ["template literal type, number and reference", "export type E2 = `${number}-${Foo}`;\n"],
    ["a CRLF file", "export interface A {\r\n  a: string;\r\n}\r\n"],
    ["template literal type inside an interface member", "export interface I { e: `on${string}` }\n"],
    ["template literal type inside a multi-line interface", "export interface I {\n  e: `on${string}`;\n  n: `${number}px`;\n}\n"],
    ["template literal type, indexed access", "export type E3 = `${Foo[\"k\"]}`;\n"],
    ["interface method returning a Promise of an object", `export interface S {\n  load(): Promise<{ x: 1 }>;\n}\n`],
    ["interface with generic constraint", `export interface G<T extends { id: string }> {\n  v: T;\n}\n`],
    ["function type in a generic", `export type F = Fn<(a: string) => void>;\n`],
    ["indexed access after an object type alias", `export type K = { a: 1 }["a"];\n`],
  ])("accepts common type-only forms: %s", (_name, source) => {
    expect(isDeclarationOnlySource(source)).toBe(true);
  });

  it("still accepts type aliases with generics and defaults", () => {
    expect(isDeclarationOnlySource(`export type Box<T = string> = { value: T };\n`)).toBe(true);
  });

  it("fails closed on unbalanced brackets, unterminated literals and a bare side-effect import", () => {
    expect(isDeclarationOnlySource(`export interface A {\n a: string;\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export type A = 1;\n}\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export type A = "oops;\n`)).toBe(false);
    expect(isDeclarationOnlySource(`import "./side-effect.js";\nexport type A = 1;\n`)).toBe(false);
  });

  it("rejects a file with runtime code, and an empty file", () => {
    expect(isDeclarationOnlySource(`export const a = 1;\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export * from "./a.js";\nexport function f() { return 1; }\n`)).toBe(false);
    expect(isDeclarationOnlySource(`export enum E { A }\n`)).toBe(false);
    expect(isDeclarationOnlySource(`   \n`)).toBe(false);
  });
});

describe("new-source test rule and declaration-only files", () => {
  it("regression: a new barrel / type-only file not named index or types is not refused for lacking a test", () => {
    const policy = { ...DEFAULT_EVIDENCE_POLICY, required: {} };
    expect(fileIsUnchecked({ absPath: "src/runShape.ts", isNew: true }, policy)).toBe(false);
    expect(fileIsUnchecked({ absPath: "src/runShape.ts", isNew: true, declarationOnly: true }, policy)).toBe(true);
  });
});
