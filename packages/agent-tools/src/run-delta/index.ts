/**
 * `@builderforce/agent-tools/run-delta` — THE run delta engine (PRD 41 Part C, WS7 core plus the first WS8/WS9
 * dimension rules). The engine is pure and Worker-safe; hosts supply
 * {@link DeltaPorts}. No user-facing strings: verdicts, reasons and the headline are codes and counts,
 * rendered by the localized UI.
 */

export * from './contract.js';
export { blockingCodes, computeRunDelta } from './engine/computeRunDelta.js';
export { matchRenames, RENAME_MIN_JACCARD, type RenamePair, type RenameSide } from './engine/renames.js';
export { impactSet, reverseImports, DEPENDENT_HOPS, ENTRY_BADGES, type ImpactSet } from './engine/impactSet.js';
export { dimensionVerdict, metricLevels, worst, VERDICT_POLICIES, type VerdictPolicy } from './engine/verdict.js';
export { headlineModel } from './engine/headline.js';
export {
    blastRadius, fileCentrality, BLAST_RADIUS_DAMPING, BLAST_RADIUS_ITERATIONS, ENTRY_POINT_WEIGHT, MIN_PAST_SCORES,
} from './engine/blastRadius.js';
export { canonicalDelta, digestOf, DEFAULT_DIGEST_STEP, DIGEST_STEPS } from './engine/digest.js';
export { DEFAULT_REGISTRIES, DELTA_CONFIG_RULE, TEST_INTEGRITY_ERROR_RULES, TEST_INTEGRITY_RULES } from './registry/defaults.js';
export { withOverrides, type OverrideResult } from './registry/overrides.js';
export { unsafeRegex, MAX_OVERRIDE_REGEX_LENGTH, type UnsafeReason } from './registry/safeRegex.js';
export { DELTA_CONFIG_PATH } from './rules/deltaConfigChanged.js';
export { extractNamedPaths, globBase, listingOf, planSection, pathCandidates, resolveNamedPaths, MAX_NAMED_PATHS, type PathListing } from './rules/quality/namedPaths.js';
export { isFresh, isOpen } from './engine/findingFacts.js';
export { ALL_DIMENSIONS, defaultDimensionRegistry } from './registry/dimensions.js';
export { BUILT_IN_METRICS, BUILT_IN_RULES } from './rules/index.js';
export { FACT_FINDING_KINDS } from './rules/factFindings.js';
export { STRIDE_BY_RULE, STRIDE_CATEGORIES, strideOf, withStride, type StrideByParam } from './registry/stride.js';
export { ANALYZER_RULES, ANALYZER_TOOLS, OSV_MAX_DATA_AGE_DAYS } from './registry/analyzers.js';
export { analyzerKindTools } from './engine/analyzers.js';
export { normalizeRunDelta } from './engine/normalizeRunDelta.js';
export { hasPendingAnalyzers, settlePendingAnalyzers } from './engine/settlePending.js';
export * from './dynamic/index.js';
export * from './efficiency/index.js';
export { MAX_SUMMARY_SURVIVORS, runDeltaStandardsLedger, sessionStandardsLedger, summarizeRunDelta, type RunDeltaSummary, type RunDeltaSummaryMeta, type RunDeltaSurface, type StoredRunDelta } from './summary.js';
export {
    buildStandardsLedger, ledgerRuleIds, uiFileChanged,
    type LedgerFinding, type LedgerReviewAnswer, type LedgerStandard, type StandardsLedgerInput, type StandardsLedgerRow, type StandardUndecided,
    type StandardVerdict,
} from './standardsLedger.js';
export { CLOUD_RUN_ID_PREFIX, cloudRunId } from './runIds.js';
export { baselineStateOf, runDeltaToSarif, RUN_DELTA_TOOL } from './sarifExport.js';
export { ALL_SESSION_FINDINGS, sessionReport, SESSION_FINDINGS_LIMIT, type SessionDeltaReport, type SessionFinding, type SessionReportOptions } from './session.js';
export { fixTurnPrompt, type FixTurnOptions } from './fixPrompt.js';
export { fileFindings, staticFileDelta, staticSessionDelta } from './staticSession.js';
export * from './codeHealthStop.js';
export * from './grounding/answerGrounding.js';
export * from './grounding/groundingStop.js';
export { duplicationCounts, duplicationSummaryLine, failingSurvivors, type DuplicationCounts, type DuplicationSide, type DuplicationSurvivor } from './engine/duplication.js';
export { consolidationIntent, type ConsolidationIntent } from './intent/consolidationIntent.js';
export {
    duplicatesAnalyze, DUPLICATES_VERSION, MAX_DUPLICATE_FILE_BYTES, measuredLanguages, memberIdentities, memoryFingerprintCache,
    type DuplicatesOptions, type FingerprintCache, type SideTree,
} from './analysis/duplicatesAnalyzer.js';
export type { ParseProgram, SyntaxParse } from '@builderforce/code/duplicates';
export {
    duplicateScopes, isDuplicateCandidatePath, isScopeManifestPath, measuredDirs, namedDirs, SCOPE_MANIFEST_NAMES,
} from './analysis/duplicateScope.js';

export { graphShape } from './graphShape.js';
