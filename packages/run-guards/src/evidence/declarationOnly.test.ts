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
