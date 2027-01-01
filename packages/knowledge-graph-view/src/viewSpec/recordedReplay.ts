/**
 * Replaying what was recorded over a time (today, yesterday, this week, one day): what a host tells the timeline of it, and the
 * timeline's own maths. A host reads the records (`AgentWorldSurfaceProps.recorded`); this package does no reading. Pure.
 */
import type { AgentWorldCopy } from './agentWorldCopyTypes';
import { timelineModel, type TimelineModel } from './timelineLanes';

/** From `from` up to `to`, ms. */
export interface ReplayRange { from: number; to: number }

/** Somebody did something: a tick in their lane, and a stop for "next event". */
export interface RecordedMoment { agentId: string; ts: number }

/** What is left of a day once its detail is gone: how often somebody used a tool. */
export interface RecordedTotal { day: string; agentId: string; name: string; tool: string; calls: number }

/** What is known of a range now. */
export interface RecordedRange {
    /** In order of time. */
    moments: readonly RecordedMoment[];
    /** Where full detail begins, when part of the range is before it. Before it there are only `totals`. */
    detailFrom?: number;
    totals: readonly RecordedTotal[];
    /** More went on at once than could be read, so some of it is missing. */
    partial: boolean;
    loading: boolean;
    /** The last read failed; what was read before it is still here. */
    failed: boolean;
}

export interface RecordedReplay {
    /** What is known of `range`, starting to read the rest. Called while rendering; a host passes a new object once there is more. */
    read(range: ReplayRange): RecordedRange;
    /** Read again what failed. */
    retry(): void;
    /** A time in the host's own locale. Absent: the browser's. */
    formatDay?: (at: number) => string;
    formatMoment?: (at: number) => string;
}

export type ReplayPeriodId = 'today' | 'yesterday' | 'week' | 'day';

/** The choices, in order: DATA, so a further one is a further row. */
export const REPLAY_PERIODS: readonly { id: ReplayPeriodId; label: keyof AgentWorldCopy; icon: string }[] = [
    { id: 'today', label: 'replayToday', icon: 'sun' },
    { id: 'yesterday', label: 'replayYesterday', icon: 'moon' },
    { id: 'week', label: 'replayWeek', icon: 'calendar' },
    { id: 'day', label: 'replayDay', icon: 'search' },
];

export interface ReplayPeriod { id: ReplayPeriodId; range: ReplayRange }

/** Midnight where the viewer is, `days` after the day `at` is in. Through the calendar, so a 23 or 25 hour day is right. */
export function localMidnight(at: number, days = 0): number {
    const day = new Date(at);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days).getTime();
}

/** `YYYY-MM-DD` where the viewer is: what a date field takes and gives. */
export function dateValue(at: number): string {
    const day = new Date(at);
    return `${String(day.getFullYear()).padStart(4, '0')}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** The range from one local midnight to another, never past `now`; undefined when none of it has happened. */
function until(from: number, to: number, now: number): ReplayRange | undefined {
    return from < now ? { from, to: Math.min(to, now) } : undefined;
}

/** A week begins on Monday. */
const sinceMonday = (at: number): number => (new Date(at).getDay() + 6) % 7;

const RANGES: Readonly<Record<Exclude<ReplayPeriodId, 'day'>, (now: number) => ReplayRange | undefined>> = {
    today: now => until(localMidnight(now), localMidnight(now, 1), now),
    yesterday: now => until(localMidnight(now, -1), localMidnight(now), now),
    week: now => until(localMidnight(now, -sinceMonday(now)), localMidnight(now, 1), now),
};

/** The period chosen at `now`; for `day`, the date field's value. Undefined for a date that is none, or has not begun. */
export function replayPeriod(id: ReplayPeriodId, now: number, date?: string): ReplayPeriod | undefined {
    let range: ReplayRange | undefined;
    if (id !== 'day') range = RANGES[id](now);
    else {
        const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date ?? '') ?? [];
        if (!year) return undefined;
        const from = new Date(Number(year), Number(month) - 1, Number(day)).getTime();
        if (dateValue(from) !== date) return undefined;
        range = until(from, localMidnight(from, 1), now);
    }
    return range && { id, range };
}

/** The lanes of a period: its axis is the whole period, whenever its first and last events were. */
export function recordedModel(range: ReplayRange, { moments, detailFrom }: RecordedRange): TimelineModel {
    const model = timelineModel(moments, undefined);
    return { ...model, start: range.from, span: Math.max(1, range.to - range.from), empty: false, session: true, ...(detailFrom === undefined ? {} : { detailFrom }) };
}

/** The first moment after `at`. */
export const nextMoment = (moments: readonly RecordedMoment[], at: number): number | undefined => moments.find(moment => moment.ts > at)?.ts;

/** How much faster than it happened a period plays: an hour takes a minute, twelve seconds or three. */
export const PERIOD_SPEEDS = [60, 300, 1200] as const;
