import { describe, expect, it } from "vitest";
import { isTestSourcePath } from "./testPaths.js";

describe("isTestSourcePath", () => {
  it("keeps the JS rule: test dirs, test./spec. files and .test./.spec./.e2e. infixes", () => {
    for (const p of ["a/__tests__/x.ts", "tests/x.ts", "pkg/test/x.js", "spec/x.ts", "e2e/x.ts", "test.ts", "a/x.test.ts", "a/x.spec.tsx", "a/x.e2e.ts"]) {
      expect(isTestSourcePath(p), p).toBe(true);
    }
    for (const p of ["src/a.ts", "src/attest.ts", "src/latest/x.ts", "src/contest.js"]) expect(isTestSourcePath(p), p).toBe(false);
  });

  it("recognises every other ecosystem's test-file convention", () => {
    for (const p of [
      "crates/a/src/parse_test.rs", "crates/a/src/parse_tests.rs", "crates/a/src/fit/tests.rs", "crates/a/tests/it.rs",
      "pkg/server_test.go", "pkg/test_app.py", "pkg/app_test.py", "spec/models/user_spec.rb", "lib/user_test.rb", "test_user.rb",
      "src/UserTest.java", "src/UserTests.cs", "src/UserTest.kt", "src/UserSpec.kt", "src/UserTest.php", "Sources/UserTests.swift",
      "src/parse_test.c", "src/parse_unittest.cc", "src/parse_test.cpp", "a\\b\\parse_test.rs",
    ]) expect(isTestSourcePath(p), p).toBe(true);
  });

  it("does not read a production file of those languages as a test", () => {
    for (const p of [
      "crates/a/src/lib.rs", "crates/a/src/attest.rs", "crates/a/src/contests.rs", "pkg/server.go", "pkg/latest.py", "pkg/testing.py",
      "src/Contest.java", "src/Attest.cs", "src/Latest.kt", "src/Protest.php", "Sources/App.swift", "src/test_helpers_impl.c",
    ]) expect(isTestSourcePath(p), p).toBe(false);
  });
});
