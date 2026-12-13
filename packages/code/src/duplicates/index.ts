/**
 * `@builderforce/code/duplicates` - the duplicate-implementation detector: per-file fingerprints (cacheable by content
 * hash, which the caller supplies) and whole-tree groups (exact, near, same-name). Pure and runtime-neutral (Worker,
 * browser and Node alike); built on `/parse`, never a parser of its own. `DuplicateMatch` and every other type live in
 * `types.ts` only.
 */

export * from "./types.js";
export { duplicateFingerprint, type ParseErrorSink } from "./fingerprint.js";
export { identifierRoles, type IdentifierRoles, type OxcParseResult, type ParseProgram } from "./identifierRoles.js";
export { findDuplicateGroups } from "./group.js";
