/**
 * The Diagnostics' lines for the host's "Keep it current" state and diagnostic journal (the `loadTrace` answer's `schedule` and
 * `journal`). PURE and English on purpose, like the rest of the diagnostics: a triager reads them, not the person.
 */

import type { LoadTrace, LoadTraceSchedule } from './loadTraceTypes';

/** Journal lines listed, newest last. */
export const JOURNAL_LINES = 80;

const stamp = (at: number): string => new Date(at).toISOString();

/** One line: the schedule's choice, what is stored, what is armed, and the last save and trigger. */
export function scheduleLine(schedule: LoadTraceSchedule): string {
    if (schedule.active === false) return 'schedule: not running in this window';
    const set = schedule.lastSet
        ? `${schedule.lastSet.keep}@${stamp(schedule.lastSet.at)}${schedule.lastSet.error ? ` error=${schedule.lastSet.error}` : ''}`
        : 'none';
    const trigger = schedule.lastTrigger
        ? `${schedule.lastTrigger.kind}:${schedule.lastTrigger.outcome}${schedule.lastTrigger.runOutcome ? `>${schedule.lastTrigger.runOutcome}` : ''}@${stamp(schedule.lastTrigger.at)}${schedule.lastTrigger.error ? ` error=${schedule.lastTrigger.error}` : ''}`
        : 'none';
    return `schedule: active=true keep=${schedule.keep} stored=${schedule.stored} armed=${schedule.armed} trusted=${schedule.trusted} `
        + `noRepository=${schedule.noRepository} memento=${schedule.memento} lastSet=${set} lastTrigger=${trigger}`;
}

/** The schedule line (when the host reports one) and the journal's newest lines, indented like the host log. */
export function hostJournalLines(host: Pick<LoadTrace, 'schedule' | 'journal'> | null | undefined): string[] {
    const lines: string[] = [];
    if (host?.schedule) lines.push(scheduleLine(host.schedule));
    if (host?.journal?.length) {
        lines.push(`host journal (newest ${Math.min(host.journal.length, JOURNAL_LINES)}):`);
        for (const l of host.journal.slice(-JOURNAL_LINES)) lines.push(`  ${l}`);
    }
    return lines;
}
