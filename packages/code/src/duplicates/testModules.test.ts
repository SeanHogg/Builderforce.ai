import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handUnit } from "./handUnits.fixture.js";
import { testModuleFiles, testModulePaths } from "./testModules.js";

describe("testModulePaths", () => {
  it("regression: a mod.rs resolves its test module beside it", () => {
    expect(testModulePaths({ path: "crates/bfi-gguf/src/types/mod.rs", testModules: ["test_blocks"] })).toEqual([
      "crates/bfi-gguf/src/types/test_blocks.rs", "crates/bfi-gguf/src/types/test_blocks/mod.rs",
    ]);
  });

  it("regression: a lib.rs (and main.rs) resolves its test module beside it", () => {
    expect(testModulePaths({ path: "src/lib.rs", testModules: ["test_fixtures"] })).toEqual([
      "src/test_fixtures.rs", "src/test_fixtures/mod.rs",
    ]);
    expect(testModulePaths({ path: "main.rs", testModules: ["t"] })).toEqual(["t.rs", "t/mod.rs"]);
  });

  it("regression: any other foo.rs resolves its test module under foo/", () => {
    expect(testModulePaths({ path: "src/foo.rs", testModules: ["x"] })).toEqual(["src/foo/x.rs", "src/foo/x/mod.rs"]);
  });

  it("regression: a file with no test modules resolves nothing; a `\\` path resolves `/`-separated", () => {
    expect(testModulePaths({ path: "src/foo.rs" })).toEqual([]);
    expect([...testModuleFiles([{ path: "src\\foo.rs", testModules: ["x"] }])]).toEqual(["src/foo/x.rs", "src/foo/x/mod.rs"]);
  });
});

describe("findDuplicateGroups with Rust test modules", () => {
  const copyPair = (testFile: string) => {
    const hash = "same";
    return [
      handFile("crates/bfi-gguf/src/types/mod.rs", [], { testModules: ["test_blocks", "blocks_check"] }),
      handFile(testFile, [handUnit(testFile, "check_blocks", { hash })]),
      handFile("crates/bfi-gguf/src/reader.rs", [handUnit("crates/bfi-gguf/src/reader.rs", "read_blocks", { hash })]),
    ];
  };

  it("regression: a declared test-module file's units are left out by default and counted with includeTests", () => {
    for (const testFile of ["crates/bfi-gguf/src/types/test_blocks.rs", "crates/bfi-gguf/src/types/blocks_check/mod.rs"]) {
      expect(findDuplicateGroups(copyPair(testFile))).toEqual([]);
      expect(findDuplicateGroups(copyPair(testFile), { includeTests: true }).map((g) => g.match)).toEqual(["exact"]);
    }
  });

  it("regression: an undeclared sibling stays a production file", () => {
    const files = copyPair("crates/bfi-gguf/src/types/blocks.rs");
    expect(findDuplicateGroups(files).map((g) => g.match)).toEqual(["exact"]);
  });
});
