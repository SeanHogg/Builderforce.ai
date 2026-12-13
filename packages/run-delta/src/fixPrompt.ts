/**
 * run-delta/fixPrompt.ts — the agent-facing FIX TURN instruction: what a run's own changes made worse, handed back to the run
 * for one more turn before it may end. MODEL-facing text (an agent prompt, like run-guards' `shipNudge`), not UI. Pure.
 */

import { duplicationSummaryLine } from './engine/duplication.js';
import { consolidationSection, consolidationWork, hasConsolidationWork, honestyLines } from './fixPromptConsolidation.js';
import type { ConsolidationIntent } from './intent/consolidationIntent.js';
import type { SessionDeltaReport, SessionFinding } from './session.js';

/** The most findings one fix prompt lists; the rest are a count. */
export const FIX_PROMPT_MAX_LINES = 20;
const PARAMS_MAX = 120;

/** Code written must be used: a fresh unused export or file is actionable whatever its severity. */
const ALWAYS_ACTIONABLE = new Set(['unused-export', 'unused-file']);

/**
 * Findings that warrant a fix turn: blocking, a fresh error/warning, or fresh unused code. Other info-level findings (e.g. a type-only
 * cycle) never do. `report.findings` holds only FRESH findings (`isFresh`), which already leaves out a duplicate group that shrank or
 * was edited in place; a consolidation run lists the surviving copies separately.
 */
export function actionableFindings(report: SessionDeltaReport): SessionFinding[] {
    return report.findings
        .filter((f) => f.blocking || f.severity === 'error' || f.severity === 'warn' || ALWAYS_ACTIONABLE.has(f.ruleId))
        .sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

function detailOf(f: SessionFinding): string {
    const params = Object.entries(f.params).map(([k, v]) => `${k}=${v}`).join(', ');
    const text = [params, f.snippet?.trim()].filter(Boolean).join(' | ');
    return text.length > PARAMS_MAX ? `${text.slice(0, PARAMS_MAX - 1)}…` : text;
}

function lineOf(f: SessionFinding): string {
    const where = f.files.length ? `${f.files.join(', ')}${f.line !== undefined ? `:${f.line}` : ''}` : 'unknown file';
    const detail = detailOf(f);
    return `- [${f.blocking ? 'blocking ' : ''}${f.severity}] ${f.ruleId} — ${where}${detail ? ` — ${detail}` : ''}`;
}

export interface FixTurnOptions {
    /** The run was already told once that duplication could not be measured: do not say it again. */
    unmeasuredReported?: boolean;
}

/** The instruction that sends the run back to fix what it introduced (and, on a consolidation run, the copies that survive); null when nothing is actionable. */
export function fixTurnPrompt(
    report: SessionDeltaReport, round: number, maxRounds: number, intent?: ConsolidationIntent, opts: FixTurnOptions = {},
): string | null {
    const items = actionableFindings(report);
    const work = consolidationWork(report, intent, opts.unmeasuredReported);
    const consolidating = hasConsolidationWork(work);
    if (items.length === 0 && !consolidating) return null;
    const out: string[] = consolidating ? [...consolidationSection(work, round, maxRounds)] : [];
    if (items.length > 0) {
        const lines = items.slice(0, FIX_PROMPT_MAX_LINES).map(lineOf);
        const more = items.length - lines.length;
        if (consolidating) out.push('');
        out.push(
            `Your changes in this run introduced ${items.length} problem${items.length === 1 ? '' : 's'} compared with where the run started (fix round ${round} of ${maxRounds}):`,
            ...lines,
            ...(more > 0 ? [`…and ${more} more`] : []),
            '',
            'Fix them in the files you touched. Do not suppress, skip or delete checks, tests or rules to make them go away. Then finish.',
        );
    }
    if (round >= maxRounds && items.length > 0) out.push('If one cannot be fixed here, say which and why in your final answer.');
    if (!work && report.counts.persisting > 0) out.push(`(${report.counts.persisting} older problems already existed before this run; they are not yours to fix.)`);
    out.push(...honestyLines(report, work, round, maxRounds));
    if (report.duplication) out.push(duplicationSummaryLine(report.duplication));
    return out.join('\n');
}
