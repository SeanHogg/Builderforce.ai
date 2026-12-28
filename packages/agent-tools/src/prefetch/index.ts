/**
 * `@builderforce/agent-tools/prefetch` — the SHARED deterministic-first PreFetch actions
 * (docs/done/2026-11.md, deterministic-first PreFetch archive): the registry rows and executors every surface
 * with a workspace and a shell runs identically — the editor (VSIX) and on-prem
 * (agent-runtime) — plus tool detection. ONE copy; a surface adds only what is its own
 * (the editor's LSP diagnostics) and its probe for detection
 * (`@builderforce/agent-tools/node-prefetch`).
 *
 * Pure: every tool runs through the host's `CapabilityProvider` (its shell and repo).
 */

import { scanRunner } from './scan.js';
export { SCAN_ROW, scanRunner, runScanAction } from './scan.js';
export { scanPrepared, type PreparedScan } from '../scan/tool.js';
import { typecheckWithTsc, depsAudit, lintCheck, secretsScan, testsRelated } from './checkExecutors.js';
import { codePackExecutors } from './codePackExecutors.js';
import type { PrefetchExecHost, PrefetchRunner } from './contract.js';
import { DIAG_TYPECHECK } from './rows.js';
import { writeExecutors } from './writeExecutors.js';

export * from './contract.js';
export { AUDIT_TOOL, PREFETCH_TOOLS, TOOL_GROUPS, declaredPackages, detectTools, offeredToolIds, type ToolProbe } from './tools.js';
export { DIAG_TYPECHECK, SHARED_PREFETCH_ROWS } from './rows.js';
export {
    CONTEXT_PREFETCH_BUDGET_MS, CONTEXT_PREFETCH_ROWS, CONTEXT_PRE_SEARCH, SYMBOLS_WHERE_DEFINED,
    contextExecutors, rowsForSurface, seamExecutors, type ContextCapabilities, type ContextCapability, type PrefetchSurface,
    type TotalContextCapabilities,
} from './contextRows.js';
export { PREFETCH_LIST_CAP, PREFETCH_OUTPUT_CAP, PREFETCH_SCRATCH_DIR, capOutput, fenced, safePath } from './exec.js';
export {
    OPEN_IN_GRAPH_LABEL_KEY, OPEN_KNOWLEDGE_GRAPH_COMMAND, codePackFindings, forgetCodePackFindings, readPartitions,
} from './codePackExecutors.js';
export { parseCodemod } from './writeExecutors.js';
export {
    KNOWLEDGE_FOCUS_PARAM, KNOWLEDGE_INTENT_PARAMS, KNOWLEDGE_REVIEW_PARAM, MAX_URL_FOCUS, knowledgeIntentFromQuery, knowledgeSurfaceQuery,
    type KnowledgeSurfaceIntent,
} from './knowledgeSurfaceLink.js';
export { CHIP_FOCUS_MAX } from './graphChip.js';
export {
    CHOOSE_FOLDER_LABEL_KEY, KNOWLEDGE_GRAPH, KNOWLEDGE_PREFETCH_ROWS, KNOWLEDGE_REVIEW_DIR, OPEN_KNOWLEDGE_REVIEW_COMMAND,
    graphFocusOf, graphShown, knowledgeChipIntent, knowledgePrefetchExecutors, openInGraphChip, reviewInViewExecutor, reviewTargetOf,
    withKnowledgeRows,
    type KnowledgeChipIntent, type KnowledgeReviewSession, type KnowledgeRowsHost, type PortWithRows,
} from './knowledgeRows.js';
export { typecheckWithTsc };

/** One executor per {@link SHARED_PREFETCH_ROWS} row, run through `host`. */
export function sharedPrefetchExecutors(host: PrefetchExecHost): Record<string, PrefetchRunner> {
    return {
        scan: scanRunner(() => host.caps.repoRead),
        [DIAG_TYPECHECK]: typecheckWithTsc(host),
        'lint.check': lintCheck(host),
        'deps.audit': depsAudit(host),
        'secrets.scan': secretsScan(host),
        'tests.related': testsRelated(host),
        ...codePackExecutors(host),
        ...writeExecutors(host),
    };
}

export type { ScanSource } from '../scan/tool.js';
