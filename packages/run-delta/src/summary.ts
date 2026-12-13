/**
 * run-delta/summary.ts — the compact, storable projection of a {@link RunDelta} (PRD 41 §C14).
 *
 * The summary is what a history list renders (one row per run × repo) and what the server indexes;
 * the full delta rides along only on {@link StoredRunDelta}. Pure: the caller supplies `computedAt`.
 */

import { duplicationCounts, hasDuplicationData, type DuplicationCounts } from './engine/duplication.js';
import type { DimensionId, HeadlineModel, RunDelta, Verdict } from './contract.js';

/** The most surviving duplicate groups a stored summary lists; the counts stay whole. */
export const MAX_SUMMARY_SURVIVORS = 20;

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
}

export interface StoredRunDelta extends RunDeltaSummary {
    delta: RunDelta;
}

export function summarizeRunDelta(
    delta: RunDelta,
    meta: { repoKey: string; surface: RunDeltaSurface; mode: 'interactive' | 'autonomous'; computedAt: string },
): RunDeltaSummary {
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
    };
}
