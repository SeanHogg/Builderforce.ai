/**
 * @builderforce/agent-tools — the runtime-agnostic agent tool contract shared by the
 * cloud (Cloudflare Worker `api`) and on-prem (Node `agent-runtime`) engines.
 *
 * One {@link ToolDefinition} shape, capability-gated by a {@link CapabilityProvider},
 * collected in a {@link ToolRegistry}, driven by an injectable {@link AgentEngine}.
 * Import this package — never duplicate the contract per runtime.
 */

export * from "./capabilities.js";
export * from "./modelRoles.js";
// THE engineering standards (D8): the registry, and the block a code-capable run's instructions carry (also `./standards` alone).
export * from "./standards/index.js";
// Versioned per-agent grants (role, tools, model, resource ceilings), refused when they exceed the parent's.
export * from "./agentRoleManifest.js";
// THE shape reader of a write call (path, body, replacements, `edits[]` batches) — run-guards reads it too.
// Path overlap — the rule a planner's hand-off uses to decide which tasks may run side
// by side in one working tree.
export * from "./workstreamScope.js";
export * from "./writeScope.js";
export * from "./methodology.js";
export * from "./gzipText.js";
export * from "./jsonKeyRead.js";
export * from "./tool.js";
export * from "./registry.js";
export * from "./toolAliases.js";
// THE catalog id ⇄ advertised name translation (`tasks.archive_many` ⇄ `builtin_tasks_archive_many`).
export * from "./toolNaming.js";
export * from "./engine.js";
export * from "./spec.js";
export * from "./tool-side-effect.js";
export * from "./gate-lowering.js";
// THE list of relay frames that carry a dispatch payload — the on-prem relay runs them; the API's `/forward` door refuses them.
export * from "./hostDispatchFrame.js";
export { PATCH_MARKERS, gatePathCandidates, parsePatchHeader, patchHeaderPaths, type PatchHeaderKind } from "./gatePaths.js";
export * from "./policyGateCallKey.js";
export * from "./core-tools.js";
export { memoryWorkspaceFs, snapshotWorkspaceFs } from "./memoryWorkspaceFs.js";
export { createRepoCapabilities } from "./workspace.js";
export { commandStatusTool, commandStopTool } from "./shell-tools.js";
export { shellFailure, shellFailureError } from "./shell-job-types.js";
export { requiresExecApproval, workspaceCommandNeedsConfirmation, workspaceCommandRefusal, type ExecAsk, type ExecSecurity } from "./workspaceCommandPolicy.js";
export { sliceFileLines } from "./fileWindow.js";
export { workspaceMemoryReadTool, workspaceMemorySearchTool } from "./workspace-memory-tools.js";
export * from "./writeOverwriteGuard.js";
export * from "./psychometric-dims.js";
export * from "./psychometrics.js";
// An agent's personality → THE AgentSpec (manifest front matter, canvas card, registered agent all build it here).
export * from "./agentPersonality.js";
export * from "./agentFrontMatter.js";
export * from "./knowledge-notes.js";
export * from "./toolFailure.js";
export * from "./memoryFactKeys.js";
export * from "./run-knowledge.js";
export * from "./skill-tools.js";
export * from "./subagent-tools.js";
export * from "./live-subagent-tools.js";
export * from "./childCapabilities.js";
export * from "./git-tools.js";
// THE shell-command reader (segments, tokens, git's subcommand) — run-guards' read-only classifier reads it too.
export * from "./shell-segments.js";
export * from "./readOnlyShell.js";
// "Does this command switch a checkout's branch?" — `run_command` refuses that over pending changes.
export { detectBranchSwitch, type BranchSwitch } from "./branch-switch.js";
// THE porcelain reader + pending-changes phrase (run_command's refusal and the on-prem issue workflow's).
export { parsePorcelainPaths, pendingChangesSummary } from "./git-status.js";
// THE side-by-side worktree path (`../<branch>-wt` from the repo top level) git_commit, cleanup and the refusals share.
export { worktreeNameFor, worktreePathFor } from "./worktree-path.js";
// The run's default checkout in a folder that CONTAINS checkouts (pure resolver).
export * from "./defaultRepo.js";
export * from "./symbol-tools.js";
export * from "./semantic-tools.js";
export * from "./stableStringify.js";
export * from "./policyGateCallKey.js";
export * from './codeAnalysis.js';
export { analyzeCodebaseTool, ANALYZERS, analyzerCommand, bundledAnalyzers, knipRemoveFilesCommand, knipReportCommand, parseAnalyzerJson, savedCodeAnalysisSummary, setBundledAnalyzers, TYPESCRIPT_PIN } from './codeAnalysisTool.js';
export type { AnalyzerName, AnalyzerSpec, AnalyzerToolProgress, AnalyzerToolState, AnalyzerToolsProgress, BundledAnalyzerEntries, TimedToolEntry } from './codeAnalysisTool.js';
export { DEFAULT_MEASURE_MAX_FILES, HARD_MEASURE_MAX_FILES, measuredPathsOf, measureCodeSize } from './measureCodeSize.js';
export type { CodeSizeMeasurement, CodeSizePort } from './measureCodeSize.js';
export { codeSizePortOf, measureCodeSizeTool } from './measureCodeSizeTool.js';
export { PerformanceMeter } from "./performanceMeter.js";
export { compareSource, supportsPerformancePath } from "./sourcePerformance.js";
export type { SourceTreeParse } from "./treePerformance.js";
export { analyzePerformance, measurePerformance, type PerformanceCounters } from './performance.js';
export { analyzeRunDeltaTool, type RunDeltaPort } from './analyzeRunDeltaTool.js';
export { analyzeRunEfficiencyTool, type RunEfficiencyPort } from './analyzeRunEfficiencyTool.js';
// The code pack for memory's knowledge graph (PRD 38); also the `./knowledge` subpath.
export * from './knowledge/index.js';
// The ONE lexical scorer (tool_search / skill ranking) + the deferred-tool meta tool.
export * from "./toolSearch.js";
// LLMLingua-2 compression policy for oversized prose (cost lever C8); the compressor is
// injected and fenced code is never sent.
export * from "./compress.js";
// Adaptive retrieval depth (cost lever C4): start at 3, widen only on a flat score field.
export * from "./retrievalK.js";
// Prose-only compression (`compressProse`, code never) + the `read_compressed` tool (C8).
export * from "./proseCompress.js";
export * from "./read-compressed-tool.js";
// Deterministic pre-search (identifiers → symbol index + text search, no model call) and
// the model-free "where is X defined" answer.
export * from "./preSearch.js";
export * from "./symbolAnswer.js";
// The paths a text names — the context pack's focus and run-end memory's file anchors.
export * from "./focusPaths.js";
// `local_research`: a local model reads files and answers; its (question, file set) cache.
export * from "./researchCache.js";
export * from "./local-research-tool.js";
// `code_dossier` and `visualizer_show` (docs/specs/code-dossier.md §7).
export * from "./knowledge/dossier/tools.js";
// `repo_map` from the local definition index when Builderforce Desktop is absent.
// The run delta's L3 analyzer adapters (PRD 41 §B7): one tool per file, over a host process port.
export * from "./delta/adapters/index.js";
// The run delta's optional dynamic tier (PRD 41 C6.2, C8.4): benchmarks, related tests with coverage, StrykerJS.
export * from "./delta/dynamic/index.js";
// Specs as data: the ROADMAP gap register, a spec's open items (status tables, checklists), THE near-duplicate
// title rule, and the "every open item has a ticket" coverage join (api `roadmap.align_tickets`, the Brain's finish gate).
export * from "./specs/gapRegister.js";
export * from "./specs/nearDuplicateTitle.js";
export * from "./specs/specOpenItems.js";
export * from "./specs/ticketCoverage.js";
// THE HTML/XML entity decoder (the document extractor's, shared with the agent runtime's web_fetch).
export { decodeEntities } from "./htmlEntities.js";

export { parseJsonRecord } from "./jsonRecord.js";
// THE blocked-rename retry policy (pure; the caller injects the rename): the bfi host's part files and the
// editor's local-first `renameDurably` both retry through it.
export { retryBlockedRename, type RenameRetry } from "./renameRetry.js";

export { scanTool } from './scan/tool.js';
export { analyzeCpuProfileTool } from './scan/cpuProfileTool.js';
