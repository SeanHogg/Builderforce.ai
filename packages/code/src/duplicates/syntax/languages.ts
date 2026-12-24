/**
 * syntax/languages.ts - the per-language rows of the tree-sitter front end, as DATA: which node types are units, where their
 * name / parameters / body are, which leaves are bindings, literal names, strings, numbers and comments, and how a test unit is
 * recognised. Keyed by the tree-sitter language name, so the file extensions stay `grammars.ts`'s ONE table. JS/TS has no row:
 * it is read by oxc (`fingerprint.ts`). Pure.
 *
 * Callees, and why the two front ends reach the same answer by different roads: oxc resolves scopes, so the JS front end keeps a
 * callee literal exactly when it is unbound or imported (an operation the file did not define) and makes a local one a
 * placeholder. Tree-sitter has no scope resolution, so each row names its call nodes' callee fields as DATA (`callees`, or
 * `calleeFirstChildOf` where the grammar has no field) and `syntaxStreams.ts` keeps a bare callee literal unless the unit binds
 * that name itself (a parameter, a local closure): bound in the unit stays a placeholder. Both say "the operation is part of the
 * implementation, a renamed local is not", so `vdupq_n_f32(w)` vs `vaddq_f32(w)` is never an exact duplicate in any language.
 */

import { treeSitterLanguageOf } from "../../parse/grammars.js";
import type { SyntaxLanguage } from "./types.js";

const set = (...items: string[]): ReadonlySet<string> => new Set(items);

// Java and Kotlin are OS-bound only under a Kotlin Multiplatform source-set segment (`src/androidMain/...`, `src/iosArm64Main/...`,
// `src/androidTest/...`: the one shape in `sourceSets.ts`), never a bare `android/` or `ios/` directory: elsewhere they run on a JVM.
const KMP_SOURCE_SET_BOUND = "source-set" as const;

const RUST: SyntaxLanguage = {
  id: "rust",
  platformBound: true,
  units: {
    function_item: { kind: "function", methodIn: ["impl_item", "trait_item"] },
    // `impl<T> Cursor<T>` is named `Cursor`, `impl fmt::Display for io::Bar` is named `Bar`.
    impl_item: { kind: "class", name: ["type"], nameRepeat: "type" },
    trait_item: { kind: "class" },
  },
  bindings: set("identifier", "shorthand_field_identifier"),
  literals: set("field_identifier", "type_identifier", "primitive_type", "lifetime"),
  // A path is API surface (`Self::new`, `std::mem::swap`), and so is a macro's name (`println!`).
  literalFields: { macro_invocation: ["macro"], scoped_identifier: ["path", "name"], scoped_type_identifier: ["path"] },
  callees: { call_expression: ["function"] },
  strings: set("string_literal", "raw_string_literal", "char_literal"),
  numbers: set("integer_literal", "float_literal"),
  comments: set("line_comment", "block_comment"),
  test: {
    // `#[test]`, `#[tokio::test]`, and a `cfg` gate that requires `test`: `#[cfg(test)]`, `#[cfg(all(test, feature = "x"))]`.
    marker: /#\[\s*(?:cfg\s*\(\s*(?:all\s*\()?\s*test\b[^\]]*|(?:[A-Za-z_][\w]*::)*test\s*)\]/,
    attributes: set("attribute_item"),
    containers: set("mod_item"),
  },
};

const PYTHON: SyntaxLanguage = {
  id: "python",
  platformBound: false,
  units: {
    function_definition: { kind: "function", methodIn: ["class_definition"] },
    class_definition: { kind: "class" },
  },
  bindings: set("identifier"),
  literals: set(),
  literalFields: { attribute: ["attribute"], keyword_argument: ["name"] },
  callees: { call: ["function"] },
  strings: set("string", "concatenated_string"),
  numbers: set("integer", "float"),
  comments: set("comment"),
  // pytest reads test FILES (`test_*.py`, `*_test.py`, `tests/`): the one test-path rule. A `test_` name in production code is not a test.
};

const GO: SyntaxLanguage = {
  id: "go",
  platformBound: true,
  // Go tests live in `_test.go` files: the path rule excludes them.
  units: { function_declaration: { kind: "function" }, method_declaration: { kind: "method" } },
  bindings: set("identifier"),
  literals: set("field_identifier", "type_identifier", "package_identifier", "label_name"),
  callees: { call_expression: ["function"] },
  strings: set("interpreted_string_literal", "raw_string_literal", "rune_literal"),
  numbers: set("int_literal", "float_literal", "imaginary_literal"),
  comments: set("comment"),
};

const JAVA: SyntaxLanguage = {
  id: "java",
  platformBound: KMP_SOURCE_SET_BOUND,
  units: {
    method_declaration: { kind: "method" },
    constructor_declaration: { kind: "method" },
    class_declaration: { kind: "class" },
    enum_declaration: { kind: "class" },
    record_declaration: { kind: "class" },
  },
  bindings: set("identifier"),
  literals: set("type_identifier"),
  literalFields: { method_invocation: ["name"], field_access: ["field"], marker_annotation: ["name"], annotation: ["name"] },
  strings: set("string_literal", "character_literal"),
  numbers: set("decimal_integer_literal", "hex_integer_literal", "octal_integer_literal", "binary_integer_literal",
    "decimal_floating_point_literal", "hex_floating_point_literal"),
  comments: set("line_comment", "block_comment"),
  test: { marker: /@(?:Test|ParameterizedTest|RepeatedTest|TestFactory|TestTemplate)\b/ },
};

const CSHARP: SyntaxLanguage = {
  id: "c_sharp",
  platformBound: true,
  label: "C#",
  units: {
    method_declaration: { kind: "method" },
    constructor_declaration: { kind: "method" },
    local_function_statement: { kind: "function" },
    class_declaration: { kind: "class" },
    struct_declaration: { kind: "class" },
    record_declaration: { kind: "class" },
  },
  bindings: set("identifier"),
  literals: set("predefined_type"),
  literalFields: { member_access_expression: ["name"], attribute: ["name"] },
  callees: { invocation_expression: ["function"] },
  strings: set("string_literal", "verbatim_string_literal", "raw_string_literal", "interpolated_string_expression", "character_literal"),
  numbers: set("integer_literal", "real_literal"),
  comments: set("comment"),
  test: { marker: /\[\s*(?:[\w.]*\.)?(?:Test|TestMethod|TestCase|Fact|Theory|TestClass|TestFixture)\b/ },
};

const PHP: SyntaxLanguage = {
  id: "php",
  platformBound: false,
  units: {
    function_definition: { kind: "function" },
    method_declaration: { kind: "method" },
    class_declaration: { kind: "class" },
    trait_declaration: { kind: "class" },
  },
  // `$x` is `variable_name(name)`: only those names are locals; every other `name` (a call, a member, a class) is kept.
  bindings: set(),
  bindingParents: set("variable_name"),
  literals: set("name"),
  strings: set("string", "encapsed_string", "heredoc", "nowdoc"),
  numbers: set("integer", "float"),
  comments: set("comment"),
  // PHPUnit: an `@test` docblock or a `#[Test]` attribute (a `test*` method lives in a `*Test.php` file, the path rule).
  test: { marker: /@test\b|#\[\s*(?:\\?PHPUnit\\Framework\\Attributes\\)?Test\b/, attributes: set("comment") },
};

const RUBY: SyntaxLanguage = {
  id: "ruby",
  platformBound: false,
  units: {
    method: { kind: "function", methodIn: ["class", "module"] },
    singleton_method: { kind: "method" },
    class: { kind: "class" },
    module: { kind: "class" },
  },
  bindings: set("identifier"),
  literals: set("constant", "instance_variable", "class_variable", "global_variable", "simple_symbol"),
  literalFields: { call: ["method"] },
  strings: set("string", "delimited_symbol", "heredoc_body", "regex", "character"),
  numbers: set("integer", "float"),
  comments: set("comment"),
  // Minitest and RSpec live in `*_test.rb` / `*_spec.rb` / `test/` files: the one test-path rule.
};

const KOTLIN: SyntaxLanguage = {
  id: "kotlin",
  platformBound: KMP_SOURCE_SET_BOUND,
  // The tree-sitter-grammars Kotlin grammar: a declaration's name is its `name` field, its other parts direct children of a
  // known type. Every name is an `identifier`: a type is one inside `user_type`, a member the last child of `navigation_expression`.
  units: {
    function_declaration: {
      kind: "function", params: "function_value_parameters", body: "function_body",
      methodIn: ["class_declaration", "object_declaration"],
    },
    class_declaration: { kind: "class", body: "class_body" },
    object_declaration: { kind: "class", body: "class_body" },
  },
  bindings: set("identifier"),
  literals: set(),
  literalParents: set("user_type"),
  literalLastChildOf: set("navigation_expression"),
  calleeFirstChildOf: set("call_expression"),
  strings: set("string_literal", "multiline_string_literal", "character_literal"),
  numbers: set("number_literal", "float_literal"),
  comments: set("line_comment", "block_comment"),
  test: { marker: /@Test\b/ },
};

const SWIFT: SyntaxLanguage = {
  id: "swift",
  platformBound: true,
  units: {
    function_declaration: { kind: "function", paramItem: "parameter", methodIn: ["class_declaration", "protocol_declaration"] },
    class_declaration: { kind: "class" },
  },
  bindings: set("simple_identifier"),
  literals: set("type_identifier"),
  // `.member` and an argument label (`median:`) are API surface.
  literalParents: set("navigation_suffix", "value_argument_label"),
  calleeFirstChildOf: set("call_expression"),
  strings: set("line_string_literal", "multi_line_string_literal", "raw_string_literal"),
  numbers: set("integer_literal", "real_literal", "hex_literal", "oct_literal", "bin_literal"),
  comments: set("comment", "multiline_comment"),
  // XCTest methods live in a test target (`Tests/`, `*Tests.swift`): the one test-path rule.
};

// `int f(void)` takes no parameter.
const C_FUNCTION = { kind: "function", name: ["declarator"], nameRepeat: "declarator", params: "parameter_list", emptyParams: ["void"] } as const;
// C and C++ are one grouping family: a `.h` header is read by the C++ grammar and a `.c` file by the C one, so the same C
// function in both must compare (and hash) alike. Each unit still carries its own `language`.
const C_LEAVES = {
  groupFamily: "c-family",
  platformBound: true,
  bindings: set("identifier"),
  literals: set("field_identifier", "type_identifier", "primitive_type", "statement_identifier", "namespace_identifier"),
  callees: { call_expression: ["function"] },
  strings: set("string_literal", "char_literal", "system_lib_string", "concatenated_string", "raw_string_literal"),
  numbers: set("number_literal"),
  comments: set("comment"),
};

const C: SyntaxLanguage = { id: "c", units: { function_definition: C_FUNCTION }, ...C_LEAVES };

const CPP: SyntaxLanguage = {
  id: "cpp",
  label: "C++",
  units: {
    // An out-of-line `int Box::total(int f)` is a method, reported as `Box::total`.
    function_definition: { ...C_FUNCTION, methodIn: ["class_specifier", "struct_specifier"], qualifiedBy: "qualified_identifier" },
    class_specifier: { kind: "class" },
    struct_specifier: { kind: "class" },
  },
  ...C_LEAVES,
};

/** Every row, by tree-sitter language name. */
export const SYNTAX_LANGUAGES: Readonly<Record<string, SyntaxLanguage>> = Object.fromEntries(
  [RUST, PYTHON, GO, JAVA, CSHARP, PHP, RUBY, KOTLIN, SWIFT, C, CPP].map((row) => [row.id, row]),
);

/** The row that reads `path`, undefined for JS/TS (oxc's) and for a language without one. */
export function syntaxLanguageOf(path: string): SyntaxLanguage | undefined {
  const language = treeSitterLanguageOf(path);
  return language === undefined ? undefined : SYNTAX_LANGUAGES[language];
}
