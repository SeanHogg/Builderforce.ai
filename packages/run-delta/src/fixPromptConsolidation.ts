/**
 * run-delta/fixPromptConsolidation.ts — the CONSOLIDATION part of the fix turn: on a consolidate / dedupe / refactor run the
 * duplicate implementations that existed before the run are the task, so they are listed as work and never called "not yours
 * to fix". MODEL-facing text, pure. {@link fixTurnPrompt} composes it.
 */

import type { DuplicationSurvivor } from './engine/duplication.js';
import { sessionPath } from './engine/findingFacts.js';
import type { ConsolidationIntent } from './intent/consolidationIntent.js';
import type { SessionDeltaReport } from './session.js';

const SURVIVOR_LINES_MAX = 20;

export interface ConsolidationWork {
    /** The copies still in the touched scope, the ones the task names first. */
    survivors: DuplicationSurvivor[];
    /** The scope's duplicate count did not go down although it started above zero. */
    stalled: boolean;
    /** The duplicates analyzer did not run, so nothing can be claimed either way. */
    unmeasured: boolean;
}

const names = (s: DuplicationSurvivor, named: ReadonlySet<string>): boolean =>
    (s.name !== undefined && named.has(s.name)) || s.members.some((m) => named.has(m.replace(/:\d+$/, '')));

/** The one line that says duplication could not be measured; asked for ONCE per run (a measurement that threw or timed out says it too). */
export const UNMEASURED_LINE = 'Duplication could not be measured on this run, so your final answer must say that and must not claim the consolidation is complete.';

/**
 * The consolidation work a report leaves, or null when the task is not a consolidation. `unmeasuredReported`: the run was already
 * told once that duplication could not be measured, so it is not asked again.
 */
export function consolidationWork(
    report: SessionDeltaReport, intent: ConsolidationIntent | undefined, unmeasuredReported = false,
): ConsolidationWork | null {
    if (!intent?.consolidation) return null;
    const d = report.duplication;
    if (!d) return { survivors: [], stalled: false, unmeasured: !unmeasuredReported };
    const named = new Set(intent.named.map(sessionPath));
    const survivors = [...d.survivors].sort((a, b) => Number(names(b, named)) - Number(names(a, named)));
    return {
        survivors,
        stalled: d.measured && d.scopeBefore.groups > 0 && d.scopeAfter.groups >= d.scopeBefore.groups,
        unmeasured: !d.measured && !unmeasuredReported,
    };
}

const survivorLine = (s: DuplicationSurvivor): string => `- ${s.match} match${s.name ? ` "${s.name}"` : ''}: ${s.members.join(', ')}`;

/** Whether the work still needs a fix turn: copies survive, the count stalled, or the run has yet to be told duplication could not be measured. */
export const hasConsolidationWork = (work: ConsolidationWork | null): work is ConsolidationWork =>
    work !== null && (work.survivors.length > 0 || work.stalled || work.unmeasured);

export function consolidationSection(work: ConsolidationWork, round: number, maxRounds: number): string[] {
    if (work.survivors.length === 0) return [`This task is a consolidation (fix round ${round} of ${maxRounds}).`];
    const shown = work.survivors.slice(0, SURVIVOR_LINES_MAX).map(survivorLine);
    const more = work.survivors.length - shown.length;
    return [
        `This task is a consolidation, so the duplicate implementations that existed before this run are the work to finish (fix round ${round} of ${maxRounds}).`,
        `${work.survivors.length} duplicate implementation${work.survivors.length === 1 ? ' is' : 's are'} still present in the files you touched or that the task names; each line is one thing implemented more than once (path:line):`,
        ...shown,
        ...(more > 0 ? [`…and ${more} more`] : []),
        '',
        'For each one, migrate every caller to a single implementation and DELETE the others. Do not keep a wrapper or re-export that leaves a second copy alive.',
    ];
}

/** Lines every non-null prompt may need beyond its body: the unmeasured warning and the last-round honesty rule. */
export function honestyLines(report: SessionDeltaReport, work: ConsolidationWork | null, round: number, maxRounds: number): string[] {
    const out: string[] = [];
    if (work?.unmeasured) out.push(UNMEASURED_LINE);
    if (work && round >= maxRounds && (report.duplication?.survivors.length ?? 0) > 0) {
        out.push('This is the last round. In your final answer quote the measured duplicate-implementation line below verbatim and list each surviving copy above as NOT done; never report the consolidation as complete.');
    }
    return out;
}
