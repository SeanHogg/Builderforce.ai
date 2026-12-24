import { describe, expect, it } from "vitest";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { NAMES_A, NAMES_B } from "../testFixtures.js";
import type { FileFingerprint } from "../types.js";
import { FIXTURES_A } from "./syntaxFixtures.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";

const syntax = duplicateSyntaxPort();
const rust = FIXTURES_A.find((f) => f.language === "rust")!;

async function fp(path: string, text: string): Promise<FileFingerprint> {
  const errors: unknown[] = [];
  const print = await syntaxFingerprint(path, text, `h:${path}`, syntax, (e) => errors.push(e));
  expect(errors.map(String)).toEqual([]);
  return print;
}

describe("tree-sitter front end: Rust test markers and test modules", () => {
  it("regression: #[cfg(all(test, feature = \"x\"))] marks a module's units as tests", async () => {
    const source = `${rust.impl(NAMES_A)}\n#[cfg(all(test, feature = "x"))]\nmod tests {\n${rust.impl(NAMES_B)}}\n`;
    const byName = new Map((await fp("src/lib.rs", source)).units.map((u) => [u.name, u]));
    expect(byName.get(NAMES_A.fn)?.test).toBeUndefined();
    expect(byName.get(NAMES_B.fn)?.test).toBe(true);
  });

  it("regression: #[cfg(not(test))] and #[cfg(testing)] are no test markers", async () => {
    for (const attr of ["#[cfg(not(test))]", "#[cfg(testing)]"]) {
      const print = await fp("src/lib.rs", `${attr}\nmod real {\n${rust.impl(NAMES_A)}}\n`);
      expect(print.units.find((u) => u.name === NAMES_A.fn)?.test, attr).toBeUndefined();
    }
  });

  it("regression: a body-less #[cfg(test)] mod declaration records the module as a test module (bfi-gguf types/mod.rs)", async () => {
    const print = await fp("crates/bfi-gguf/src/types/mod.rs", `pub mod blocks;\n#[cfg(test)]\nmod test_blocks;\n\n${rust.impl(NAMES_A)}`);
    expect(print.testModules).toEqual(["test_blocks"]);
    expect(print.units.find((u) => u.name === NAMES_A.fn)?.test).toBeUndefined();
  });

  it("regression: a cfg(test) mod under other attributes (bfi-models lib.rs `mod test_fixtures;`) is recorded too", async () => {
    const print = await fp("crates/bfi-models/src/lib.rs", `pub mod gguf;\n\n#[cfg(test)]\n#[allow(dead_code)]\nmod test_fixtures;\n`);
    expect(print.testModules).toEqual(["test_fixtures"]);
  });

  it("regression: a module with a body or without a test gate records no test module", async () => {
    const print = await fp("src/lib.rs", `pub mod blocks;\n#[cfg(test)]\nmod tests {\n${rust.impl(NAMES_B)}}\n`);
    expect(print.testModules).toBeUndefined();
  });
});
