/**
 * run-delta/session.ts — the SESSION projection of a {@link RunDelta}: "what did MY session make worse?".
 *
 * An agent (over MCP, or a stop hook) gets back only the fresh (introduced / changed, not waived) findings in the files its
 * session touched, blocking ones first. Pure: the host computes the delta against a baseline (a git ref or a run's own
 * baseline); this only projects it. No user-facing strings: rule ids, params and codes.
 */

import type { DeltaFinding, DimensionId, Lineage, MeasuredBy, RunDelta, Severity, Verdict } from './contract.js';
import { compareStr } from './engine/text.js';
import { duplicationCounts, type DuplicationCounts } from './engine/duplication.js';
import { filesOf, grewOf, isFresh, sessionPath } from './engine/findingFacts.js';
import { DUPLICATE_KIND } from './registry/analyzers.js';
import { unmeasuredRules } from './ruleCoverage.js';

export const SESSION_FINDINGS_LIMIT = 50;
/** The `limit` that keeps every fresh finding (a standards ledger must see them all, never only the first page). */
export const ALL_SESSION_FINDINGS = Number.MAX_SAFE_INTEGER;

/** The analyzer-pending codes are the engine's own "still measuring" marker, not a blocker of the session. */
const PENDING_PREFIX = 'analyzer-pending:';

export interface SessionFinding {
    ruleId: string;
    dimension: DimensionId;
    severity: Severity;
    /** Only fresh lineages appear (`introduced` / `changed`). */
    lineage: Lineage;
    /** Root-relative, from the finding's evidence and identity members. */
    files: string[];
    line?: number;
    snippet?: string;
    params: Record<string, string | number>;
    /** Its rule id is among the delta's blocking codes. */
    blocking: boolean;
    /** A `changed` group that gained a member (a duplicate group that gained a copy). Absent otherwise. */
    grew?: true;
    confidence: 'measured' | 'heuristic';
}

export interface SessionDeltaReport {
    runId: string;
    /** The repository root every path in this report (`changedFiles`, `findings[].files`) is relative to. */
    repoRoot?: string;
    baseCommit?: string;
    headline: Verdict;
    blocking: string[];
    /** The session's files that were measured. */
    changedFiles: string[];
    findings: SessionFinding[];
    truncated: boolean;
    counts: { introduced: number; changed: number; resolved: number; persisting: number };
    analyzers: Array<{ tool: string; status: string; reason?: string }>;
    /** The measured before/after duplicate-implementation, clone and unused-code counts (scope = the session's paths). */
    duplication?: DuplicationCounts;
    /** The ids among {@link SessionReportOptions.coverage} this delta did not measure (`ruleCoverage.ts`). Absent unless asked. */
    unmeasured?: string[];
}

export interface SessionReportOptions {
    /** Only findings touching these root-relative paths are kept. Absent: every fresh finding. */
    paths?: readonly string[];
    /** The repository root the delta's (root-relative) paths are relative to. */
    repoRoot?: string;
    baseCommit?: string;
    limit?: number;
    /** What a consolidation task names: a duplicate group named so is reported as a survivor even outside `paths`. */
    named?: readonly string[];
    /** Rule ids whose coverage the report states (`unmeasured`): a standards ledger asks for its rules. Absent: not stated. */
    coverage?: readonly string[];
}

/** Severity, most severe first (lower is more severe): the session's finding order, and the fix prompt's group order. */
export const SEVERITY_RANK: Readonly<Record<Severity, number>> = { error: 0, warn: 1, info: 2 };
/** The worst status a tool reported across the dimensions it measures wins. */
const STATUS_RANK: Readonly<Record<string, number>> = { failed: 0, skipped: 1, pending: 2, ok: 3 };

/**
 * Blocking exactly as the engine derives a rule's code from findings (`blockingCodes`): a FRESH finding (`isFresh`: introduced
 * or changed, not waived) of severity `error` whose rule id is among the delta's blocking codes. Confidence plays no part.
 */
const makesRuleBlock = (f: DeltaFinding, blocking: ReadonlySet<string>): boolean =>
    isFresh(f) && f.severity === 'error' && blocking.has(f.ruleId);

function toSessionFinding(f: DeltaFinding, blocking: ReadonlySet<string>): SessionFinding {
    const at = f.evidence.find((e) => e.side === 'after') ?? f.evidence[0];
    return {
        ruleId: f.ruleId, dimension: f.dimension, severity: f.severity, lineage: f.lineage, files: filesOf(f),
        ...(at?.line !== undefined ? { line: at.line } : {}), ...(at?.snippet !== undefined ? { snippet: at.snippet } : {}),
        params: f.params, blocking: makesRuleBlock(f, blocking), confidence: f.confidence,
        ...(f.ruleId === DUPLICATE_KIND && grewOf(f) ? { grew: true as const } : {}),
    };
}

function compareFindings(a: SessionFinding, b: SessionFinding): number {
    return Number(b.blocking) - Number(a.blocking)
        || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
        || compareStr(a.files[0] ?? '', b.files[0] ?? '')
        || (a.line ?? 0) - (b.line ?? 0)
        || compareStr(a.ruleId, b.ruleId);
}

function analyzersOf(delta: RunDelta): SessionDeltaReport['analyzers'] {
    const byTool = new Map<string, MeasuredBy>();
    for (const row of delta.dimensions.flatMap((d) => d.measuredBy)) {
        const held = byTool.get(row.tool);
        if (!held || (STATUS_RANK[row.status] ?? 3) < (STATUS_RANK[held.status] ?? 3)) byTool.set(row.tool, row);
    }
    return [...byTool.values()].sort((a, b) => compareStr(a.tool, b.tool))
        .map((r) => ({ tool: r.tool, status: r.status, ...(r.reason ? { reason: r.reason } : {}) }));
}

export function sessionReport(delta: RunDelta, opts: SessionReportOptions = {}): SessionDeltaReport {
    const limit = opts.limit ?? SESSION_FINDINGS_LIMIT;
    const wanted = opts.paths ? new Set(opts.paths.map(sessionPath)) : undefined;
    const blockingCodes = delta.blocking.filter((c) => !c.startsWith(PENDING_PREFIX));
    const blocking = new Set(blockingCodes);
    const all = delta.dimensions.flatMap((d) => d.findings);
    const touching = (f: DeltaFinding): boolean => !wanted || filesOf(f).some((p) => wanted.has(p));
    const counts = { introduced: 0, changed: 0, resolved: 0, persisting: 0 };
    for (const f of all) if (f.lineage !== 'present' && touching(f)) counts[f.lineage]++;
    const fresh = all.filter((f) => isFresh(f) && touching(f)).map((f) => toSessionFinding(f, blocking)).sort(compareFindings);
    const changedFiles = delta.impact.changedFiles.filter((p) => !wanted || wanted.has(p));
    return {
        runId: delta.runId, ...(opts.repoRoot ? { repoRoot: opts.repoRoot } : {}),
        ...(opts.baseCommit ? { baseCommit: opts.baseCommit } : {}), headline: delta.headline,
        blocking: blockingCodes, changedFiles, findings: fresh.slice(0, limit), truncated: fresh.length > limit, counts,
        analyzers: analyzersOf(delta),
        duplication: duplicationCounts(delta, opts.paths, opts.named),
        ...(opts.coverage ? { unmeasured: unmeasuredRules(delta, opts.coverage) } : {}),
    };
}
