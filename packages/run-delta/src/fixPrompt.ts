/**
 * run-delta/fixPrompt.ts — the agent-facing FIX TURN instruction: what a run's own changes made worse, handed back to the run
 * for one more turn before it may end. MODEL-facing text (an agent prompt, like run-guards' `shipNudge`), not UI. Pure.
 */

import type { SessionDeltaReport, SessionFinding } from './session.js';

/** The most findings one fix prompt lists; the rest are a count. */
export const FIX_PROMPT_MAX_LINES = 20;
const PARAMS_MAX = 120;

/** Findings that warrant a fix turn: blocking, or a fresh error/warning. Info-level (e.g. a type-only cycle) never does. */
export function actionableFindings(report: SessionDeltaReport): SessionFinding[] {
    return report.findings
        .filter((f) => f.blocking || f.severity === 'error' || f.severity === 'warn')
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

/** The instruction that sends the run back to fix what it introduced; null when nothing is actionable. */
export function fixTurnPrompt(report: SessionDeltaReport, round: number, maxRounds: number): string | null {
    const items = actionableFindings(report);
    if (items.length === 0) return null;
    const lines = items.slice(0, FIX_PROMPT_MAX_LINES).map(lineOf);
    const more = items.length - lines.length;
    const out = [
        `Your changes in this run introduced ${items.length} problem${items.length === 1 ? '' : 's'} compared with where the run started (fix round ${round} of ${maxRounds}):`,
        ...lines,
        ...(more > 0 ? [`…and ${more} more`] : []),
        '',
        'Fix them in the files you touched. Do not suppress, skip or delete checks, tests or rules to make them go away. Then finish.',
    ];
    if (round >= maxRounds) out.push('If one cannot be fixed here, say which and why in your final answer.');
    if (report.counts.persisting > 0) out.push(`(${report.counts.persisting} older problems already existed before this run; they are not yours to fix.)`);
    return out.join('\n');
}
