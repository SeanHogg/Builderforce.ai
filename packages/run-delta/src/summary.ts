/**
 * run-delta/summary.ts — the compact, storable projection of a {@link RunDelta} (PRD 41 §C14).
 *
 * The summary is what a history list renders (one row per run × repo) and what the server indexes;
 * the full delta rides along only on {@link StoredRunDelta}. Pure: the caller supplies `computedAt`.
 */

import { duplicationCounts, hasDuplicationData, type DuplicationCounts } from './engine/duplication.js';
import type { DimensionId, HeadlineModel, RunDelta, Verdict } from './contract.js';
import { actionableFindings } from './fixPrompt.js';
import { ALL_SESSION_FINDINGS, sessionReport, type SessionDeltaReport } from './session.js';
import { buildStandardsLedger, ledgerRuleIds, type LedgerReviewAnswer, type LedgerStandard, type StandardsLedgerRow } from './standardsLedger.js';
import { MAX_SUMMARY_SURVIVORS } from './summaryCaps.js';

export { MAX_SUMMARY_SURVIVORS };

/** Where the delta was computed. */
export type RunDeltaSurface = 'vscode' | 'cloud' | 'web';

export interface RunDeltaSummary {
    runId: string;
    repoKey: string;
    surface: RunDeltaSurface;
    mode: 'interactive' | 'autonomous';
    /** ISO-8601. */
    computedAt: string;
    headline: Verdict;
    summary: HeadlineModel;
    verdicts: Partial<Record<DimensionId, Verdict>>;
    /** Findings whose lineage is exactly `introduced` / `resolved`, across every dimension. */
    counts: { introduced: number; resolved: number };
    blastRadius: { score: number; band: 'low' | 'medium' | 'high' };
    blocking: string[];
    digest: string;
    /** Before/after duplicate, clone and unused-code counts of the measured directories. Absent when nothing was measured or counted, and on summaries stored before this field existed. */
    duplication?: DuplicationCounts;
    /** The engineering standards' PASS/FAIL ledger (D8 §2.5). Absent when no standards were handed in, and on summaries stored before this field existed. */
    standards?: StandardsLedgerRow[];
}

export interface StoredRunDelta extends RunDeltaSummary {
    delta: RunDelta;
}

export interface RunDeltaSummaryMeta {
    repoKey: string;
    surface: RunDeltaSurface;
    mode: 'interactive' | 'autonomous';
    computedAt: string;
    /** The engineering standards registry the host hands in (agent-tools' `ENGINEERING_STANDARDS`); absent ⇒ no ledger. */
    standards?: readonly LedgerStandard[];
    /** The reviewer's per-standard answers; absent ⇒ every reviewed standard is `pending`. */
    review?: readonly LedgerReviewAnswer[];
}

/**
 * The ledger of one session report: its fresh, actionable findings over its changed files. The ONE report → ledger step, shared by
 * the stored summary (below) and a host that measured with `staticSessionDelta` (the pipeline bench's fixture workdir).
 *
 * A rules-decided standard passes only on what was MEASURED: build the report with `coverage: ledgerRuleIds(standards)` so it
 * states which of those rules did not measure (`unmeasured`); a report that does not state it vouches for none, so its clean
 * rules rows are `pending` / `not-measured`. A TRUNCATED report (findings past its `limit` were dropped) cannot pass one either:
 * its only finding may be a dropped one (`pending` / `truncated`).
 */
export function sessionStandardsLedger(
    report: SessionDeltaReport, standards: readonly LedgerStandard[], review?: readonly LedgerReviewAnswer[],
): StandardsLedgerRow[] {
    return buildStandardsLedger({
        standards, review, changedFiles: report.changedFiles, findings: actionableFindings(report),
        unmeasured: report.unmeasured ?? ledgerRuleIds(standards), truncated: report.truncated,
    });
}

/**
 * THE ledger of a run's delta: every fresh, actionable finding over its changed files (uncapped), the same scope as the duplication
 * counts, with the delta's own coverage. The stored summary reads it, and so does a host's live card of the run (VS Code `cardOf`).
 */
export function runDeltaStandardsLedger(
    delta: RunDelta, standards: readonly LedgerStandard[], review?: readonly LedgerReviewAnswer[],
): StandardsLedgerRow[] {
    const report = sessionReport(delta, { paths: delta.impact.changedFiles, limit: ALL_SESSION_FINDINGS, coverage: ledgerRuleIds(standards) });
    return sessionStandardsLedger(report, standards, review);
}

export function summarizeRunDelta(delta: RunDelta, meta: RunDeltaSummaryMeta): RunDeltaSummary {
    const verdicts: Partial<Record<DimensionId, Verdict>> = {};
    let introduced = 0;
    let resolved = 0;
    for (const d of delta.dimensions) {
        verdicts[d.id] = d.verdict;
        for (const f of d.findings) {
            if (f.lineage === 'introduced') introduced += 1;
            else if (f.lineage === 'resolved') resolved += 1;
        }
    }
    // Scoped to the run's changed files (the same scope the session report uses); only the stored survivor LIST is capped.
    const counts = duplicationCounts(delta, delta.impact.changedFiles);
    const duplication = { ...counts, survivors: counts.survivors.slice(0, MAX_SUMMARY_SURVIVORS) };
    return {
        runId: delta.runId,
        repoKey: meta.repoKey,
        surface: meta.surface,
        mode: meta.mode,
        computedAt: meta.computedAt,
        headline: delta.headline,
        summary: delta.summary,
        verdicts,
        counts: { introduced, resolved },
        blastRadius: { score: delta.blastRadius.score, band: delta.blastRadius.band },
        blocking: [...delta.blocking],
        digest: delta.digest,
        ...(hasDuplicationData(duplication) ? { duplication } : {}),
        ...(meta.standards ? { standards: runDeltaStandardsLedger(delta, meta.standards, meta.review) } : {}),
    };
}
