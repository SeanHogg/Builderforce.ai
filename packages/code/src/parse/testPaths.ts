/**
 * testPaths.ts — THE rule for "is this a test file", for every language (one rule for the code pack's routes, the callback owners,
 * the repo map's ranking, the run notes and the duplicate detector): a file in a test directory (`__tests__/`, `test/`, `tests/`,
 * `spec/`, `e2e/`), a file named `test.*` / `spec.*`, or one whose name ends in `.test.*`, `.test-util.*`, `.spec.*`, `.e2e.*` or
 * `.e2e-spec.*`; plus each other ecosystem's own file-name convention ({@link LANGUAGE_TEST_FILE}). Pure.
 */

const TEST_SOURCE_PATH = /(?:^|\/)(?:__tests__|tests?|spec|e2e)\/|(?:^|\/)(?:test|spec)\.[^/]+$|\.(?:test|test-util|spec|e2e|e2e-spec)\.[^/]+$/i;

/**
 * The test-file names of the ecosystems whose convention is a name suffix or prefix, not a `.test.` infix: Rust `*_test.rs` /
 * `*_tests.rs`, a `tests.rs` module file (`mod tests;`) and a `test_*.rs` one (`#[cfg(test)] mod test_blocks;`), Go `*_test.go`, Python `test_*.py` / `*_test.py`, Ruby `*_spec.rb` / `*_test.rb` / `test_*.rb`, JVM, .NET, PHP and
 * Swift `*Test.*` / `*Tests.*` (and Kotlin `*Spec.kt`), C/C++ `*_test.c*` / `*_unittest.cc`. Case-sensitive: `Test` is a class suffix.
 */
const LANGUAGE_TEST_FILE = new RegExp([
  String.raw`_tests?\.rs$`, String.raw`(?:^|\/)tests\.rs$`, String.raw`(?:^|\/)test_[^/]+\.rs$`,
  String.raw`_test\.go$`,
  String.raw`(?:^|\/)test_[^/]+\.py$`, String.raw`_test\.py$`,
  String.raw`_(?:spec|test)\.rb$`, String.raw`(?:^|\/)test_[^/]+\.rb$`,
  String.raw`[a-z0-9]Tests?\.(?:java|kt|kts|cs|php|swift)$`, String.raw`[a-z0-9]Spec\.kt$`,
  String.raw`_(?:unit)?tests?\.(?:c|cc|cpp|cxx)$`,
].join("|"));

/** Whether a (root-relative, `/` or `\` separated) path is a test file. */
export function isTestSourcePath(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  return TEST_SOURCE_PATH.test(p) || LANGUAGE_TEST_FILE.test(p);
}
