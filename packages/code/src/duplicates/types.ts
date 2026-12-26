/**
 * The vocabulary of the duplicate-implementation detector: what a unit is, what a file fingerprints to, what a group
 * is, and the constants that decide what counts. Pure types and constants.
 */

/**
 * The detector revision: bump it whenever normalization, shingling or grouping changes what a fingerprint holds or a group
 * means. Hosts derive their fingerprint cache key from it, so a bump invalidates every cached fingerprint.
 */
// v5: label references and typed second declarators are classified correctly (no false exact duplicates); cached fingerprints keyed on this.
// v6: `as const` / `o.var` / `let:` no longer open a declaration list, and a label definition is literal in any position (no false exacts).
// v7: member / property / shorthand / enum names, `case` constants, JSX tag + attribute names are literal, and `<T, const U>` no longer opens a declaration list (no false exacts).
// v8: `{` is a block only after a closed set of tokens (else an object), class-body members are placeholders, JSX tags are a stack, generator `*` only after `{ , ; }` (no false exacts).
// v9: identifiers are classified from the parser's AST (oxc), not from the surrounding tokens: typed class fields are placeholders, template expressions are no longer blanked, a literal `$0` member is escaped, `type` / `get` / `set` locals are placeholders, an identifier with no role is literal.
// v10: template quasis are computed from the literal (`.js` and `.ts` agree), the `constructor` key and every `import('x').A.B` name are literal, and a file with syntax errors contributes no units (never cached).
// v11: confirm candidates against executable bodies, including embedded template content and imported operations.
// v12: non-JS languages (Rust, Python, Go, Java, C#, PHP, Ruby, Kotlin, Swift, C, C++) fingerprint through the tree-sitter port; units carry `language` and `test`, and groups never mix languages.
// v13: tree-sitter callees are literal unless bound in the unit, a file with a syntax error keeps its clean units (`partial`), C and C++ group
// together (`c-family`), out-of-line C++ methods are methods named `Box::total`, `f(void)` takes no parameter, Rust test-module files are tests,
// and a near / same-name group of one function per platform is a `platform-alternative` (reported, never failing).
// v14: a partly measured file also counts its `errorRegions` (ERROR spans outside any unit, code `skippedUnits` never counted); an exact
// copy is never relabelled a platform alternative, a platform-alternative group covers (drops) no nested group, and platform tokens are
// whole path tokens (directory segments and file stem; a unit name counts on the `arch` axis only).
// v15: the `os` platform axis splits only OS-bound code (C, C++, Rust, Go, Swift, C#; Java / Kotlin in an Android source set), a
// nested platform pair folds into its platform-alternative parent, and `errorRegions` also counts an ERROR that loses code beside a
// skipped unit or inside an unnamed unit node.
// v16: OS directory segments also split at camelCase (`androidMain` → android, `iosMain` → ios; never the stem or a unit name), the
// `os` axis needs EVERY member OS-bound (Java / Kotlin in an `android` / `ios` source set), and a nested platform-alternative pair is
// kept, marked `foldedInto` its parent (listed, never counted).
// v17: the os axis splits a directory segment only at the one Kotlin Multiplatform source-set shape (`sourceSets.ts`: a lowercase OS
// word or KMP alias, optional arch words, then Main / Test: `androidMain`, `iosArm64Main`, `mingwX64Test`); every other segment is one whole
// token (`ApplePush`, `macAddress`, `windowsHelpers` name no OS), and Java / Kotlin are OS-bound only under such a segment, never a bare
// `android/` or `ios/` directory: when unsure, a duplicate fails.
// v18: v17 still split a directory segment on [_.-] (apple_push named an OS). Now a directory segment names a platform value only
// if (a) it is a KMP source-set segment (its OS counts on the os axis, its Arm32/Arm64/X64/X86 words on the arch axis), or (b) the whole
// lower-cased segment is a platform word, or every [_.-] part is a platform word (an axis token or alias) or a declared qualifier
// (os, platform, arch, target, impl): linux_x64 and os_linux name platforms, apple_push / mac_address / windows-store name nothing.
// File stems and arch-axis unit names keep their full [_.-] split. x64 is an x86 token; mingw / tvos / watchos are os words; KMP
// source sets add Native and the UnitTest / InstrumentedTest suffixes; the os axis and isPlatformBound share one source-set reader.
// v19: v18 split linux_x86_64 into linux / x86 / 64 and named nothing. A directory segment now names a platform when (a) it is a KMP
// source-set segment and the member is platform-bound code (isPlatformBound): its OS on the os axis, its arch words on the arch axis;
// or (b) the whole lower-cased segment is a platform word, or its [_.-] parts (adjacent parts that rejoin into a declared compound
// word such as x86_64 / x86-64 kept whole) are each a platform word or a qualifier (os, platform, arch, target, impl, and the
// target-triple words unknown, pc, gnu, musl, msvc, eabi, eabihf, none) with at least one platform word. A qualifier-only segment
// (os_impl, gnu_impl) names nothing. i686 / i386 / x86-64 name x86; mingw / tvos / watchos (OS_ALIASES) name their OS anywhere.
// v20: the tree-sitter grammars moved (web-tree-sitter 0.27, @repomix/tree-sitter-wasms 0.1.19, the vendored Rust 0.24.2 and Swift 0.7.3): a Rust
// multi-line inner attribute, a Rust `&raw` borrow of a variable and a Swift `#expect` parse clean, and Kotlin reads the
// tree-sitter-grammars node names.
// v21: the candidate rule (run-delta duplicateScope) treats wasm-bindgen's `snippets/<crate>-<16 hex>/` output as generated, so a grouping
// cached under the old rule must not be compared with one measured under the new.
export const DETECTOR_VERSION = 21;

/** Units with fewer normalized tokens are ignored (and never stored in a fingerprint). */
export const MIN_UNIT_TOKENS = 50;
/** MinHash-estimated Jaccard at or above which two units are the same implementation, rewritten. */
export const NEAR_THRESHOLD = 0.8;
/** Confirmation for structural and same-name candidates: the executable bodies must share at least half their shingles. */
export const BODY_CONFIRMATION = 0.5;
/** A unit with fewer DISTINCT 5-gram shingles is too repetitive (a table, a literal) to be called near anything. */
export const MIN_NEAR_SHINGLES = 12;
/** Two near candidates must also share at least this fraction of their identifier names (identifier-bag Jaccard). */
export const NEAR_IDENTIFIER_JACCARD = 0.3;
/** Same-name copies are the same thing when their bodies are at least this similar (near-stream Jaccard)... */
export const SAME_NAME_BODY_JACCARD = 0.3;
/** ...or at least this similar when they also take the same number of parameters. */
export const SAME_NAME_ARITY_JACCARD = 0.2;

export type UnitKind = "function" | "method" | "class" | "component" | "arrow";

/** The broad family of a kind: a class is never the same implementation as a callable (a host class vs a component). */
export type UnitFamily = "class" | "callable";

export const unitFamily = (kind: UnitKind): UnitFamily => (kind === "class" ? "class" : "callable");

export interface CodeUnit {
  path: string;
  name: string;
  kind: UnitKind;
  exported: boolean;
  /** 1-based, inclusive. */
  startLine: number;
  endLine: number;
  /** Normalized token count. */
  tokens: number;
  /** Hash of the normalized token stream: the exact-match key. */
  hash: string;
  /**
   * MinHash signature (fixed length) over 5-gram shingles of the NEAR token stream: free identifiers are `ID`, member names
   * (`.foo`) and object-literal keys stay literal.
   */
  signature: readonly number[];
  /** Body evidence independent of shared declarations and argument lists. */
  bodySignature?: readonly number[];
  /** Executable tokens only. A template quasi still counts as one token. */
  bodyTokens?: number;
  /** Distinct 5-gram shingles of the near stream (a repetitive unit has few). Absent on hand-built units: no floor then. */
  shingles?: number;
  /** MinHash signature over the unit's distinct identifier names (the identifier bag). Absent: no confirmation then. */
  idSignature?: readonly number[];
  /** The parameter count of a callable; absent for a class or when it cannot be read. */
  arity?: number;
  /** The unit's own file imports this unit's name (a wrapper or decorator over the imported one). */
  importsOwnName?: true;
  /** The detector language (`languages.ts`); absent: JS/TS (the oxc front end never stamps it). Groups never mix languages. */
  language?: string;
  /** A test unit inside a production file (`#[test]`, `#[cfg(test)] mod`, `def test_*`): excluded unless `includeTests`. */
  test?: true;
  /** The name as written where it is qualified (an out-of-line C++ method `Box::total`): what a group member reports. `name` stays the bare one. */
  qualifiedName?: string;
}

/** A file measured in part: its parse had a syntax error, so the units the error touches were skipped and the clean ones kept. */
export interface PartialParse {
  /** The 1-based line of the first syntax error. */
  errorLine: number;
  /** Unit nodes left out because they hold an error or sit inside one. */
  skippedUnits: number;
  /**
   * Outermost `ERROR` nodes inside no named unit that lose code `skippedUnits` does not count: one holding no unit (a mangled
   * attribute swallowing a function), or one holding skipped units plus code outside them. With any such region `skippedUnits`
   * is only a lower bound.
   */
  errorRegions: number;
}

export interface FileFingerprint {
  path: string;
  contentHash: string;
  units: CodeUnit[];
  /**
   * The parser reported this many syntax errors, so the file was NOT measured (`units` is empty): oxc returns an empty AST on a
   * fatal error, which would read every identifier as a literal. A caller never caches such a fingerprint.
   */
  parseErrors?: number;
  /**
   * The parse had a syntax error but some units were clean: those are `units`, the rest are counted here. Unlike `parseErrors`
   * such a fingerprint IS cacheable (its key names the grammar version); every measurement, cache hits included, reports it.
   */
  partial?: PartialParse;
  /**
   * Rust: the modules this file declares as test-only (`#[cfg(test)] mod test_blocks;`), by name. Grouping resolves each against
   * the file's path (`types/mod.rs` → `types/test_blocks.rs` or `types/test_blocks/mod.rs`) and reads those files as tests.
   */
  testModules?: string[];
}

export type DuplicateMatch = "exact" | "near" | "same-name" | "platform-alternative";

/** One axis of platform alternatives a group's members split along (`platforms.ts`). */
export interface PlatformSplit {
  /** `arch` or `os`. */
  axis: string;
  /** The alternative of each member, sorted and distinct (`["arm", "x86"]`). */
  alternatives: string[];
}

export interface DuplicateMember {
  path: string;
  name: string;
  startLine: number;
  endLine: number;
}

export interface DuplicateGroup {
  /** Stable: `${match}:${anchor}`. */
  id: string;
  match: DuplicateMatch;
  /** exact: the shared hash; near: the hash of the lexicographically-first member's unit; same-name: `name:<symbol>`. */
  anchor: string;
  /** Same-name groups, and any group whose members all share one name. */
  name?: string;
  /** Sorted by path then startLine; at least 2. */
  members: DuplicateMember[];
  /** Duplicated lines: the sum of the members' line spans minus the largest one. */
  lines: number;
  /** A `platform-alternative` group: the axis and alternatives its members implement (reported, never a failing duplicate). */
  platform?: PlatformSplit;
  /**
   * A `platform-alternative` group nested in another platform-alternative group (the methods of two platform classes): the id of
   * the outermost such parent. The group is still listed but is part of that one split, so it is not counted as a split of its
   * own. Absent on every other group (an exact / near / same-name parent drops a nested group instead).
   */
  foldedInto?: string;
}

export interface DuplicateOptions {
  nearThreshold?: number;
  /** Raises the floor above {@link MIN_UNIT_TOKENS}; a fingerprint never holds smaller units. */
  minTokens?: number;
  includeTests?: boolean;
}

/** Conventional per-module export names: many modules define them, and that is not duplication. */
export const SAME_NAME_IGNORE: ReadonlySet<string> = new Set([
  "default", "index", "main", "handler", "GET", "POST", "PUT", "PATCH", "DELETE",
  "loader", "action", "metadata", "generateMetadata", "config",
  "activate", "deactivate", "Page", "Layout", "RootLayout", "generateStaticParams", "middleware", "revalidate", "dynamic",
]);
