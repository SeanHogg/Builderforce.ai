/** What the "Keep it current" status says under the choices, pure: why the choice is not running, when the next review is, and how the last automatic one went. */

import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import type { ReviewScheduleBlocked, ReviewScheduleLast } from '../../types';
import { whenText } from './runModel';
import type { ScheduleFacts } from './useReviewSchedule';

/** The status lines of one root, each present only when it has something true to say. */
export interface KeepStatusLines {
    /** Why the choice is NOT armed. */
    blocked?: string;
    /** When the next review runs (an armed choice only). */
    next?: string;
    /** The last automatic review and how it went. */
    last?: string;
}

/** The local time of day of an instant, in the reader's locale. */
export const timeOfDayText = (at: number): string => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(at));

type Words = KnowledgeGraphLabels['surface']['run']['reviewCards'];

const blockedText = (w: Words, reason: ReviewScheduleBlocked): string => ({
    untrusted: w.keepBlockedUntrusted,
    'no-repository': w.keepNoRepository,
    'root-not-open': w.keepBlockedRootNotOpen,
    'not-running': w.keepBlockedNotRunning,
})[reason];

/** How the last automatic review went, in words: the run's own end when one was started, else why none was. */
function outcomeText(w: Words, last: ReviewScheduleLast): string {
    switch (last.outcome) {
        case 'started':
            return last.runOutcome ? { done: w.keepOutcomeDone, stopped: w.keepOutcomeStopped, failed: w.keepOutcomeFailed }[last.runOutcome] : w.keepOutcomeStarted;
        case 'skipped-no-files': return w.keepOutcomeNoFiles;
        case 'skipped-unchanged': case 'skipped-no-change': return w.keepOutcomeUnchanged;
        case 'skipped-late': return w.keepOutcomeLate;
        case 'skipped-reviewing': case 'skipped-in-flight': return w.keepOutcomeReviewing;
    }
}

/**
 * The lines for a choice. `noRepository` is the older host's way of saying the same as `blocked: 'no-repository'`: a host that
 * answers only `{ keep, noRepository }` still gets its line.
 */
export function keepStatusLines(labels: KnowledgeGraphLabels, facts: ScheduleFacts & { noRepository?: boolean }): KeepStatusLines {
    const w = labels.surface.run.reviewCards;
    const blocked = facts.blocked ?? (facts.noRepository ? 'no-repository' : undefined);
    const next = blocked ? undefined
        : facts.armed === 'commit' ? w.keepNextCommit
        : facts.armed === 'night' && facts.nextAt !== undefined ? fillTemplate(w.keepNextNight, { time: timeOfDayText(facts.nextAt) })
        : undefined;
    return {
        ...(blocked ? { blocked: blockedText(w, blocked) } : {}),
        ...(next ? { next } : {}),
        ...(facts.last ? { last: fillTemplate(w.keepLast, { when: whenText(facts.last.at), outcome: outcomeText(w, facts.last) }) } : {}),
    };
}
