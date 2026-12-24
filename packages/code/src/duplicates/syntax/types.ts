/**
 * syntax/types.ts - the PORT between a tree-sitter parse and the duplicate detector, and the shape of one language's row.
 * Runtime-neutral: nothing here loads a parser. A Node host binds {@link SyntaxParse} to `parseSource`
 * (`@builderforce/code/parse/node`, `duplicateSyntaxPort`); a host that binds nothing measures JS/TS only and says so.
 */

import type { UnitKind } from "../types.js";

/** The structural slice of a tree-sitter node the detector reads (web-tree-sitter's `SyntaxNode` satisfies it). UTF-16 offsets. */
export interface SyntaxNode {
  readonly type: string;
  readonly text: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly startPosition: { row: number };
  readonly endPosition: { row: number; column: number };
  readonly parent: SyntaxNode | null;
  readonly hasError: boolean;
  readonly children: SyntaxNode[];
  readonly namedChildren: SyntaxNode[];
  childForFieldName(field: string): SyntaxNode | null;
}

/**
 * The host's tree-sitter binding: parses `source` with the grammar `path` selects and hands the root to `read` (the tree is freed
 * afterwards, so `read` must finish with it). Undefined when the grammar cannot load: that file is NOT measured.
 */
export type SyntaxParse = <T>(path: string, source: string, read: (root: SyntaxNode) => T) => Promise<T | undefined>;

/** Where a unit's parts are. A key is a field name, else the type of a direct child (`part` in `syntaxUnits.ts`). */
export interface UnitRule {
  kind: UnitKind;
  /** The name: a chain of keys from the unit node (default `["name"]`). */
  name?: readonly string[];
  /** Keep following this key from the name (a C declarator inside a pointer declarator), then take a `name` field (`ns::f`). */
  nameRepeat?: string;
  /** The parameter list (default `parameters`); searched outside the body when it is no direct part (a C declarator). */
  params?: string;
  /** Count these direct children of the unit itself as the parameters (Swift has no parameter-list node). */
  paramItem?: string;
  /** The executable body (default `body`). */
  body?: string;
  /** A callable whose nearest enclosing unit is one of these types is a method. */
  methodIn?: readonly string[];
  /**
   * A callable whose name chain passes through a node of this type (C++ `qualified_identifier` of `int Box::total()`) is a method
   * defined out of line: its kind is `method` and that node's text (whitespace dropped) is its `qualifiedName`.
   */
  qualifiedBy?: string;
  /** A parameter list holding exactly one parameter with this text takes no parameter (C's `f(void)`). */
  emptyParams?: readonly string[];
}

/** How a test unit is recognised in source (a test FILE is `isTestSourcePath`'s, the one rule for every language). */
export interface TestRule {
  /** Tested against the unit's header: its preceding attribute / comment siblings plus its own text up to its name. */
  marker?: RegExp;
  /** Preceding sibling node types whose text belongs to the header (`#[test]` items; PHP's docblock comments). */
  attributes?: ReadonlySet<string>;
  /** Non-unit node types a marker excludes whole, with everything inside (`#[cfg(test)] mod tests`). */
  containers?: ReadonlySet<string>;
}

/**
 * Whether a language's code is bound to an operating system, so one copy per OS directory (`ios/` + `android/`, `win/` + `linux/`)
 * is a set of platform alternatives rather than a duplicate: `true` for always (C, C++, Rust, Go, Swift, C#), `false` for never
 * (Python, Ruby, PHP: one interpreter runs the same code everywhere), or `"source-set"`: only for a file under a directory
 * segment of the one Kotlin Multiplatform source-set shape (`sourceSets.ts`: a lowercase OS word, optional arch words, then
 * `Main` / `Test`: `androidMain`, `iosArm64Main`), never a bare `android/` or `ios/` directory (Java and Kotlin run on a JVM
 * elsewhere). The `os` axis applies only when every member is OS-bound: when unsure, a duplicate fails.
 */
export type PlatformBound = boolean | "source-set";

/** One language's row: DATA only, read by `syntaxUnits.ts` and `syntaxStreams.ts`. */
export interface SyntaxLanguage {
  /** The tree-sitter language name (`treeSitterLanguageOf`): the grammar table stays the ONE extension table. */
  id: string;
  /** How a person names the language (`C#`, `C++`); default the id. */
  label?: string;
  /**
   * Languages that share one grouping family compare against each other (C and C++: a `.h` header is read by the C++ grammar, a
   * `.c` file by the C one); default the id. It leads the exact hash and splits the units for grouping.
   */
  groupFamily?: string;
  /** OS-bound code (`platforms.ts`'s `os` axis applies only to it); default false. The `arch` axis applies to every language. */
  platformBound?: PlatformBound;
  units: Readonly<Record<string, UnitRule>>;
  /** Leaf types that become positional placeholders (`$0`, `$1`...): locals, parameters, references. */
  bindings: ReadonlySet<string>;
  /** A leaf whose PARENT is one of these types is a binding (PHP's `$name` is `variable_name(name)`). */
  bindingParents?: ReadonlySet<string>;
  /** Leaf types kept as written: field, type and property names. */
  literals: ReadonlySet<string>;
  /** A leaf whose parent is one of these types is kept as written (Swift's `.member` is `navigation_suffix`, a Kotlin type is `user_type`). */
  literalParents?: ReadonlySet<string>;
  /** Parent types whose LAST child is kept as written (Kotlin's `a.member` is `navigation_expression`: no field, no wrapper). */
  literalLastChildOf?: ReadonlySet<string>;
  /** Per parent type, the fields whose leaf is kept as written (a macro name, a called member). */
  literalFields?: Readonly<Record<string, readonly string[]>>;
  /**
   * Per call type, the field holding the callee (`call_expression: ["function"]`). A bare-identifier callee is kept as written (an
   * intrinsic or free function is the operation: `vdupq_n_f32` vs `_mm256_set1_ps`), unless the unit binds that name itself
   * (a parameter or a local closure), which stays a placeholder.
   */
  callees?: Readonly<Record<string, readonly string[]>>;
  /** Call types whose FIRST child is the callee (Kotlin and Swift `call_expression` have no field names); same rule as {@link callees}. */
  calleeFirstChildOf?: ReadonlySet<string>;
  /** Node types read whole as one `STR` token (interpolation included). */
  strings: ReadonlySet<string>;
  numbers: ReadonlySet<string>;
  /** Node types dropped. */
  comments: ReadonlySet<string>;
  test?: TestRule;
}
