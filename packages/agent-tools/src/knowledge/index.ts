/**
 * `@builderforce/agent-tools/knowledge` — the code pack for memory's knowledge graph
 * (PRD 38 §4.4–4.5, archived in `DONE.md`). Memory
 * (`@seanhogg/builderforce-memory/knowledge`) owns the graph; this supplies what code means.
 *
 * Pure and Worker-safe: the API builds graphs from uploaded snapshots with
 * {@link repoGraphToExtracted} and {@link analysisToExtracted}. The analyzers themselves run
 * through a surface's shell capability, injected by the host.
 */

export {
    CODE_LAYERS, CODE_PARTITIONS_FILE, codeParser, createCodePack, isCodePackPath, isCodePath, loadCodePartitions,
    type CodePackDeps, type SymbolSource,
} from './codePack.js';
export { knowledgePacks } from './knowledgePacks.js';
export { analysisToExtracted, analysisToExtractedYielding, repoGraphToExtracted, type SerializedRepoGraphShape } from './codeExtracted.js';
export { codeAnalyzers, runCodeAnalysis, type CodeAnalysisRun, type CodeAnalyzersDeps } from './codeAnalyzers.js';
export { CODE_FACT_RULES, CODE_FINDING_RULES, unusedCodeRule } from './codeFindings.js';
// PRD 41 §B3: FileFacts v3 from one parse tree (pure; the Node parse is `./node-file-facts`).
export { fileFactsOf, cappedFileFacts, isCappedFacts, CAPPED_EXTRACTOR, FILE_FACTS_LANGUAGES, type FileFactsInput } from './facts/fileFactsOf.js';
export type { FactNode, ImportResolver } from './facts/factsAst.js';
export { importResolver, pythonModuleCandidates } from './facts/importResolver.js';
export {
    resolveFileFacts, resolutionKey, resolvedKey, unresolveFileFacts, candidateMount, isRouterFacts, hasCandidateMounts, CANDIDATE_MOUNT, CHAIN_IMPORT,
    type RouterFiles,
} from './facts/resolveFacts.js';
export { CODE_BADGES, CODE_PACK_ID, ROOT_OUTPUT_HASH_PREFIX, codeFileNode } from './codeNodes.js';
// Organize by domain: the proposed folder layout of loose files, and the import rewrite that follows their move.
export {
    AFFINITY_MIN, DOMAIN_ID, KEEP_AT_ROOT, MAX_VOTE_PASSES, MIN_DOMAIN_SIZE, domainInputOf, proposeDomainLayout, stemOf,
    type DomainFileEdge, type DomainGroup, type DomainLayout, type DomainLayoutInput, type DomainMove, type DomainReason,
} from './domainLayout.js';
export {
    LAYER_RULE_PREFIX, toLayerRules,
    type LayerPathMatch, type ImportLayerRule,
} from './layerRules.js';
export {
    KNOWLEDGE_REVIEW_MODEL_CALLS, analysisManifestKey, analysisSha, buildStoredGraph,
    planKnowledgeReview, planKnowledgeReviewDetail, reviewIndexPort, reviewPacks, rootModuleResolution, runKnowledgeReview, storedFileHashes, workspaceCodeAnalyzers,
    type KnowledgeReviewOptions, type KnowledgeReviewPorts, type ReviewIndexPort, type StoredGraphArgs, type WorkspaceAnalyzersDeps,
} from './reviewRunner.js';
export { indexedSymbolLookup, indexedSymbolSource, type SymbolLookup } from './indexedSymbols.js';
export { planDetailLine, reviewReportText } from './reviewText.js';
export {
    LOCAL_COST_TEXT, reviewCostOf, reviewCostSuffix, type ReviewCallPrice, type ReviewCallPricePort, type ReviewCost,
} from './reviewCost.js';
export {
    KNOWLEDGE_COMPARE_SYSTEM, KNOWLEDGE_EXTRACT_SYSTEM, MAX_JUDGE_TEXT, completionJudgement, fallbackJudgement, judgeWith, replyJson,
    type JudgeCompletion,
} from './judgement.js';
export { HUMAN_FACT_SOURCE, humanFactBatch, humanFactKey } from './humanFact.js';
export {
    MAX_LISTED_FILES, createFsDirectorySource, isBuilderforceState, isSkippedPath, listsFile, normalizePath, textDocument,
    type FsDirectorySource, type FsDirectorySourceOptions, type KnowledgeFs,
} from './fsDirectorySource.js';
export { newWalkState, walkKnowledgeTree, type WalkOptions, type WalkPort, type WalkState } from './knowledgeWalk.js';
export { extractedLogFileName, manifestFileName, migratingRootFiles, analysisPendingFileName, dirtyFileName, replicaFileName, runFileName, runsIndexFileName, snapshotFileName, type KnowledgeFiles } from './fileManifest.js';
export {
    createReplicaQueue, memoryReplicaPersistence, queuedRootIdOf, relationKey, factKey, fileKey,
    type DirtySnapshot, type ReplicaAck, type ReplicaAnalysis, type ReplicaPersistence, type ReplicaQueue, type ReplicaQueueOptions,
} from './replicaQueue.js';
export { replicatedKnowledgeStore, type ReadThrough, type ReplicaTarget, type ReplicatedStoreArgs } from './replicatedStore.js';
export { GENERATION_CHECK_INTERVAL_MS, emptyReplicaState, pumpReplica, type PumpArgs, type ReplicaClient, type ReplicaFailure, type ReplicaPackStats, type ReplicaState } from './replicaPump.js';
export { buildPack, DIFF_MAX_FILES, type BuiltPack, type ReplicaSource, type SkippedRow } from './replicaPack.js';
export { knowledgeComparability, knowledgeMeasuredWith, knowledgeSideMeta, MEASURED_UNKNOWN, PACK_TOOL_PREFIX, type KnowledgeSide } from './measuredWith.js';
export { hasControlChar, isCleanKey, isCleanText, isPackPath, isSafeRelative, isWellFormedString } from './packKeyGuard.js';
export { PackAdmissionError, assertPackAdmissible, packAdmissionProblems, type PackAdmissionProblem } from './packAdmission.js';
export { installablePack } from './packInstall.js';
export { PACK_TRANSIENT_STREAK, packSourcesOf, pushPortablePack, type PackPushArgs } from './packPush.js';
export { redactPackCredentials } from './packCredentials.js';
export { planReconcile, type ReconcilePlan } from './replicaReconcile.js';
export { currentSourcesOf, enqueueFirstSync, enqueueSources, type FirstSyncCounts } from './replicaFirstSync.js';
export { PACK_ROOT_HOST, folderIdOf, isPackRootId, isWellFormedPackRootId, packRootIdFor, repoIdOfRemote, rootIdFor, rootIdOfSourceRef, rootRelOf, sourcePathOf, splitSourceRef, type RootIdParts } from './rootId.js';
export {
    canDeleteFact, factRightsCache,
    type FactAuthor, type FactRightsCache, type FactViewer, type FactsListing,
} from './factRights.js';
export { createShaCache, type ShaCache, type ShaCacheOptions, type ShaCacheRunOptions } from './shaCache.js';
export {
    FINGERPRINT_TTL_MS, GIT, fingerprintSha, forgetWorkspaceFingerprints, gitText, workspaceFingerprint,
    type GitCtx, type WorkspaceFingerprint,
} from './workspaceFingerprint.js';
export { folderPrefix, repoGraphUnder, snapshotUnder, underFolder } from './rootRelative.js';
export { forgetRootPorts, rootManifest, rootPorts, rootStore, type RootPorts } from './rootPorts.js';
export {
    DETERMINISTIC_RETAIN_MS, FAILED_RETAIN_MS, UNIDENTIFIED_RETAIN_MS, isTransientToolFailure, type AnalysisKeepOptions,
} from './analysisRetention.js';
export {
    ANALYSES_IN_ALL, ANALYSES_PER_ROOT, analysisKeyRoot,
    analyseWorkspace, analysisKeep, graphAcceptsOf, forgetWorkspaceAnalyses, readRepoGraph, workspaceAnalysisKey,
    type RepoGraphPort, type WorkspaceAnalysis, type WorkspaceAnalysisDeps,
} from './workspaceAnalysis.js';
export {
    analyseWorkspaceExtracted, type WorkspaceExtracted, type WorkspaceExtractedHooks, type WorkspaceExtractedRunner,
} from './workspaceExtracted.js';
export type { CodeAnalyzerProgress } from './analysisProgress.js';
export { analyzerToolsOf, forgetAnalyzerTools, noteAnalyzerTools } from './analyzerTools.js';
export { mapYielding, YIELD_EVERY } from './yieldLoop.js';
export { createTimeBudgetedYield, YIELD_BUDGET_MS, yieldToEventLoop, type TimeBudgetedYieldOptions } from './timeBudgetedYield.js';
export {
    EDIT_DEBOUNCE_MS, currentFileHashes, editedManifestKey, knownKeysCache, markFileEdited, markFilesEdited, markFilesEditedDetailed, pruneEditedFiles, watchFileEdits,
    type FileEditPorts, type KnownKeysCache, type FileEditResult, type FileEditOutcome, type WatchFileEditsArgs,
} from './fileEdits.js';
export { claimSimilarity, type SimilarIndex } from './claimSimilarity.js';
export { provenanceLine, type PackProvenanceParts, type ProvenanceLine } from './packProvenance.js';
export {
    mergePacks, packFromSnapshot, parsePack, rebasePackRoot, serializePack,
    type PackFromSnapshotArgs, type PackProvenance, type PackSnapshot, type PortableKnowledgePack,
} from './portablePack.js';
export { mergePacksWithCards, packFromStore, packGraph, reviewHasWork, type PackFromStoreArgs, type PackGraphQuery } from './packGraph.js';
export { buildCodeGraph } from './codeGraph.js';
export { codeGraphFindings, type CodeGraphFindings } from './codeGraphFindings.js';
export {
    NO_MODULE_ALIASES, PACKAGE_MODULE_DIR, aliasCandidates, aliasesOf, isAliasSpecifier, moduleAliasesDigest, parseConfigText, resolveImportPath,
    type ModuleAliases, type ModuleResolution,
} from './moduleAliases.js';
export { loadModuleAliases, ModuleAliasCache, type AliasConfigPorts } from './moduleAliasLoader.js';
export { listedModuleResolution, fileRollup, moduleFileCandidates, moduleFileOf, repointRollupEdges } from './codeRollup.js';
export { LAYER_IDS, isDefaultLayers, type LayerId, type LayerRule } from './codeLayers.js';
export { COVERAGE_FILES, coverageSourceState, type CoverageRoot, type CoverageSkip, type CoverageSourceState } from './codeCoverage.js';
export { istanbulLineHits, lcovLineHits, type CoverageLineHits } from './codeCoverage.js';
export { TRACE_DIR, MAX_STEPS_PER_RUN, MAX_TRACE_FILES, MAX_TOTAL_STEPS, MAX_TRACE_FILE_BYTES, readRunTraces, traceSourceState, type LastRecording, type RecordTracesProblem, type RecordTracesResult, type TraceSourceRow, type RunTrace, type RunTraceStep, type RunTraces, type TraceFileProblem, type TraceReport, type TraceSourceState } from './runTraces.js';
export { historyOf } from './worldHistory.js';
export { CHURN_DAYS, HISTORY_DAYS, HISTORY_MAX_COMMITS, churnCapWarning, churnOf, type HistoryCommit, type HistoryPort } from './historyPort.js';
export { CODEOWNERS_LOCATIONS } from './codeOwners.js';
// The code dossier (docs/specs/code-dossier.md): contract, registry, algorithms, ViewSpec and its two tools.
export { DOSSIER_FACETS, type CodeDossier, type DossierAnswer, type DossierEvidence, type DossierFacet, type DossierGap, type DossierGapReason, type EvidenceSource } from './dossier/model.js';
export type { DossierExtractor, DossierInputs, DossierScope } from './dossier/inputs.js';
export type { DossierArgs, DossierCapability, ViewDrawn, VisualizerViewCapability } from './dossier/capability.js';
export { MAX_SCOPE_QUERY_CHARS, buildDossier, resolveDossierScope, type BuildDossierOptions } from './dossier/build.js';
export { DOSSIER_EXTRACTORS } from './dossier/extractors/index.js';
export { FACET_VIEWS } from './dossier/facetViews.js';
export { REPLAY_MODES, VIEW_IDS, VIEW_SPEC_LIMITS, decodeViewSpec, encodeViewSpec, parseViewSpec, type ReplayMode, type ViewId, type ViewSpec, type ViewSpecAgents, type ViewSpecChat, type ViewSpecReplay } from './viewSpec.js';
export { ownershipOf, type AuthorShare } from './dossier/algorithms/ownership.js';
export { doa, fileAuthors, truckFactor } from './dossier/algorithms/truckFactor.js';
export { codeAge, type CodeAge } from './dossier/algorithms/codeAge.js';
export { parseCommitSubject, type CommitIntent } from './dossier/algorithms/commitIntent.js';
export { isAdrPath, parseAdr, type Adr } from './dossier/algorithms/adr.js';
export { docCommentAbove, leadingDocComment } from './dossier/algorithms/docComment.js';
export { testTitles } from './dossier/algorithms/testIntent.js';
export { glossaryOf, splitIdentifier } from './dossier/algorithms/glossary.js';
export { DOSSIER_TOOLS, codeDossierTool, visualizerShowTool } from './dossier/tools.js';
export { blobDataUrl } from './blobDataUrl.js';
export { gatewayErrorMessage } from './gatewayError.js';
export {
    createReviewRecorder, graphCounts, repoGraphEdgeCount, reviewRecordStore,
    type GraphCounts, type RecordPersistence, type ReviewRecord, type ReviewRecorder, type ReviewRecordStore, type SkippedEntry,
} from './reviewRecord.js';
export {
    MAX_PINPOINT_IMAGE_BYTES, MAX_PINPOINT_MATCHES, MAX_PINPOINT_TEXTS, PINPOINT_VISION_MAX_TOKENS, PINPOINT_VISION_SYSTEM,
    checkPinpointDataUrl, checkPinpointImage, cleanTexts, isCatalogPath, keysOfValue, matchAnchors, parseVisionReply, pinpointVisionRequest,
    type PinpointHit, type PinpointMatch, type PinpointMatchResult, type PinpointPorts, type PinpointProvenance, type VisionContentPart,
} from './pinpointMatch.js';
export {
    COPY_SAMPLE, COPY_SIMILARITY, detectSystems, duplicateCopies, manifestProjectName,
    type CopyReason, type DetectedApp, type DetectedSystem, type DetectedSystems, type DuplicateCopy, type ReadManifest, type SystemsListing,
} from './systems.js';
export { graphSystems, readSystems, recordSystems, systemsManifestKey } from './systemsRecord.js';
export { GraphReadTally, noteGraphReads, takeGraphReads, type GraphFileReads, type GraphSkipReason } from './graphReads.js';
export { ManifestBuffer, bufferedManifest, type ManifestSink, type PendingManifest } from './manifestBuffer.js';
export {
    LOCK_REFRESH_MS, LOCK_STALE_MS, acquireReplicaLock, fileReplicaLock, lockFileName,
    type ReplicaLock, type ReplicaLockPort,
} from './replicaLock.js';
export {
    BACKGROUND_TRANSIENT_STREAK, MIN_SEND_INTERVAL_MS, createReplicaHost,
    type PumpSource, type ReplicaHost, type ReplicaHostOptions, type UploadMarks,
} from './replicaHost.js';
export { type ReplicaHostClient, type SeedPort } from './replicaHostParts.js';
export { readReviewCommit, writeReviewCommit } from './reviewCommit.js';
