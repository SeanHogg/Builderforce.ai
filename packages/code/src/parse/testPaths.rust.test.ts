import { describe, expect, it } from "vitest";
import { isTestSourcePath } from "./testPaths.js";

describe("isTestSourcePath: Rust test-module files", () => {
  it("regression: a test_*.rs module file (`#[cfg(test)] mod test_blocks;`) is a test file", () => {
    for (const p of ["crates/bfi-gguf/src/types/test_blocks.rs", "crates/bfi-models/src/test_fixtures.rs", "test_util.rs", "a\\src\\test_x.rs"]) {
      expect(isTestSourcePath(p), p).toBe(true);
    }
  });

  it("regression: a name that only contains test_ is not one", () => {
    for (const p of ["crates/a/src/latest_x.rs", "crates/a/src/attest_blocks.rs", "crates/a/src/test_blocks/mod_impl.go"]) {
      expect(isTestSourcePath(p), p).toBe(false);
    }
  });
});
