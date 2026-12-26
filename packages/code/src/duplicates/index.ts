/**
 * `@builderforce/code/duplicates` - the duplicate-implementation detector: per-file fingerprints (cacheable by content
 * hash, which the caller supplies) and whole-tree groups (exact, near, same-name). Pure and runtime-neutral (Worker,
 * browser and Node alike); built on `/parse`, never a parser of its own: JS/TS reaches it through the `ParseProgram` port (oxc),
 * every other language through the `SyntaxParse` port (tree-sitter, bound by a Node host with `duplicateSyntaxPort`). `DuplicateMatch` and every other type live in
 * `types.ts` only.
 */

export * from "./types.js";
export { duplicateFingerprint, type ParseErrorSink } from "./fingerprint.js";
export { identifierRoles, type IdentifierRoles, type OxcParseResult, type ParseProgram } from "./identifierRoles.js";
export { findDuplicateGroups } from "./group.js";
export { DUPLICATE_LANGUAGES, duplicateLanguageOf, JS_LANGUAGE, JS_ONLY, languageGroup, languageLabel, unitLanguage } from "./languages.js";
export { PLATFORM_AXES, platformSplitOf, type PlatformAxis } from "./platforms.js";
export { partialParseError, syntaxFingerprint } from "./syntax/syntaxFingerprint.js";
export { SYNTAX_LANGUAGES, syntaxLanguageOf } from "./syntax/languages.js";
export { TREE_SITTER_GRAMMAR_VERSION } from "../parse/grammars.js";
export { UnionFind } from "./unionFind.js";
export type { SyntaxLanguage, SyntaxNode, SyntaxParse, TestRule, UnitRule } from "./syntax/types.js";
