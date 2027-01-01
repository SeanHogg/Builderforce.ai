/** What the timeline plays and where it stands: the live session, a recorded time or the branch's commits; the scrubbed moment, play, pause and speed. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AgentWorldSurfaceProps, ReplaySelection } from './agentWorldTypes';
import type { Commit } from '../sourceTypes';
import { PERIOD_SPEEDS, recordedModel, type RecordedReplay, type ReplayPeriod } from './recordedReplay';
import { advanceScrub, cursorRatio, pausesAt, timelineEnd, timelineModel, type TimelinePause, type TimelineWait } from './timelineLanes';

const SPEEDS = [1, 2, 4] as const;
/** Live-session playback rebuilds the world at most this often (ms); the cursor still moves every frame. */
const PLAY_EMIT_MS = 200;

export type FileEvent = NonNullable<NonNullable<AgentWorldSurfaceProps['worldState']>['files']>[number];
const NO_FILES: readonly FileEvent[] = [];
const NO_WAITS: readonly TimelineWait[] = [];
const NO_PAUSES: readonly TimelinePause[] = [];

export interface TimelinePlaybackInput {
    activity?: readonly FileEvent[] | undefined;
    commits?: readonly Commit[] | undefined;
    value: ReplaySelection;
    onChange: (next: ReplaySelection) => void;
    /** Asks the agents are waiting on: a red tick in the agent's lane. */
    waits?: readonly TimelineWait[] | undefined;
    /** Spans an agent was held by a Pause: drawn over its lane. */
    pauses?: readonly TimelinePause[] | undefined;
    /** When review runs started (ms): a green flag on the axis. */
    reviews?: readonly number[] | undefined;
    /** The scrub cursor as a time (ms), undefined at the live head: the shell rebuilds the world as it was then. */
    onScrub?: ((at: number | undefined) => void) | undefined;
    /** What was recorded, for replaying a date or a range of days. Absent ⇒ no dates are offered. */
    recorded?: RecordedReplay | undefined;
}

/** What the strip draws: the live session's events, or a recorded time's over another axis. */
function useTimelineModel({ value, activity, waits, pauses, commits, reviews, recorded }: TimelinePlaybackInput, period: ReplayPeriod | undefined) {
    const live = value.mode === 'live';
    const files = useMemo(() => (live ? activity ?? NO_FILES : NO_FILES), [live, activity]);
    const liveWaits = live ? waits ?? NO_WAITS : NO_WAITS;
    // Read when the world last changed: an open span reaches that moment (the strip redraws on every world change).
    const livePauses = useMemo(() => (live && pauses ? pausesAt(pauses, Date.now()) : NO_PAUSES), [live, pauses]);
    const reading = useMemo(() => (period ? recorded?.read(period.range) : undefined), [period, recorded]);
    const model = useMemo(() => (period && reading ? recordedModel(period.range, reading) : timelineModel(files, commits, liveWaits, reviews, livePauses)),
        [period, reading, files, commits, liveWaits, reviews, livePauses]);
    return { files, reading, model };
}

/** Tells the host the scrubbed moment at most once a frame: a pointer move rebuilds the world. */
function useScrubFrame(onScrub: TimelinePlaybackInput['onScrub']) {
    const frame = useRef<number | undefined>(undefined);
    const pendingAt = useRef<number | undefined>(undefined);
    const onScrubRef = useRef(onScrub);
    onScrubRef.current = onScrub;
    const emit = useCallback((at: number | undefined) => {
        pendingAt.current = at;
        if (frame.current !== undefined) return;
        frame.current = requestAnimationFrame(() => { frame.current = undefined; onScrubRef.current?.(pendingAt.current); });
    }, []);
    const drop = useCallback(() => {
        if (frame.current !== undefined) cancelAnimationFrame(frame.current);
        frame.current = undefined;
    }, []);
    return { emit, drop };
}

/** A commit replay steps commit by commit at the chosen speed. */
function useCommitSteps({ value, commits, onChange }: TimelinePlaybackInput, speed: number) {
    const [stepping, setStepping] = useState(false);
    const head = value.mode === 'range' ? value.to : value.commit;
    const index = useMemo(() => commits?.findIndex(item => item.sha === head) ?? -1, [commits, head]);
    useEffect(() => {
        if (!stepping) return;
        if (!commits?.length || value.mode === 'live') { setStepping(false); return; }
        const timer = window.setTimeout(() => {
            const next = commits[index + 1];
            if (next) onChange({ mode: 'commit', commit: next.sha });
            else setStepping(false);
        }, 1000 / speed);
        return () => window.clearTimeout(timer);
    }, [stepping, commits, index, onChange, speed, value.mode]);
    return { stepping, setStepping, head, index };
}

export function useTimelinePlayback(input: TimelinePlaybackInput) {
    const { value, commits, onChange, recorded } = input;
    // A recorded time is the live session's strip over another axis, held at a moment of it.
    const [period, setPeriod] = useState<ReplayPeriod>();
    const { files, reading, model } = useTimelineModel(input, period);
    const end = timelineEnd(model);
    const { emit, drop } = useScrubFrame(input.onScrub);
    // The live session plays unless paused (mockup ui.playing starts true): at the head it follows live.
    const [paused, setPaused] = useState(false);
    const [gear, setGear] = useState(0);
    const speed: number = (period ? PERIOD_SPEEDS : SPEEDS)[gear]!;
    // The scrubbed moment (ms); undefined at the live head or the replayed commit. A time, not a ratio: new activity must not move it.
    const [scrubAt, setScrubAt] = useState<number>();
    const scrubRef = useRef(scrubAt);
    scrubRef.current = scrubAt;
    const moveTo = useCallback((at: number | undefined) => { setScrubAt(at); emit(at); }, [emit]);
    /** A period begins held at its start: the person plays it, or goes to the next event. */
    const openPeriod = useCallback((next: ReplayPeriod) => { setPeriod(next); setPaused(true); moveTo(next.range.from); }, [moveTo]);
    /** The period picked over a commit replay, opened once the source is live again. */
    const nextPeriod = useRef<ReplayPeriod | undefined>(undefined);
    // A pending pointer frame belongs to the old source, even for live → Back to live.
    useLayoutEffect(() => {
        setScrubAt(undefined);
        setPaused(false);
        setPeriod(undefined);
        if (nextPeriod.current) openPeriod(nextPeriod.current);
        nextPeriod.current = undefined;
        return drop;
    }, [value, openPeriod, drop]);
    // The records went away (another project): back to the live head.
    useEffect(() => { if (period && !recorded) { setPeriod(undefined); setPaused(false); moveTo(undefined); } }, [period, recorded, moveTo]);
    const { stepping, setStepping, head, index } = useCommitSteps(input, speed);
    const mark = useMemo(() => model.marks.find(m => m.sha === head), [model, head]);
    const liveSession = value.mode === 'live' && model.session;
    // The live session plays forward from a paused or scrubbed moment at the chosen speed, and follows live once it reaches the head (mockup frame).
    const behindHead = scrubAt !== undefined;
    useEffect(() => {
        if (!liveSession || paused || !behindHead) return;
        let last: number | undefined, sent = 0, id = 0;
        let at = scrubRef.current ?? end;
        const tick = (now: number) => {
            const next = advanceScrub(at, last === undefined ? 0 : now - last, speed, end);
            last = now;
            if (next === undefined) {
                // A recorded time ends where it ends; only the live session goes on.
                moveTo(period ? end : undefined);
                if (period) setPaused(true);
                return;
            }
            at = next;
            setScrubAt(at);
            if (now - sent >= PLAY_EMIT_MS) { sent = now; emit(at); }
            id = requestAnimationFrame(tick);
        };
        id = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(id);
    }, [liveSession, paused, behindHead, speed, end, emit, moveTo, period]);

    /** The cursor holds at `at` and the world rebuilds there; in the live session that is a pause. */
    const holdAt = (at: number | undefined) => {
        if (liveSession && at !== undefined) setPaused(true);
        moveTo(at);
    };
    const toggleLive = () => {
        if (!paused) { holdAt(scrubAt ?? end); return; }
        // Played to its end: again from the start.
        if (period && scrubAt !== undefined && scrubAt >= end) moveTo(period.range.from);
        setPaused(false);
    };
    const toggleSteps = () => {
        // Nothing in the live session to play: the branch's commits replay one by one.
        if (!stepping && commits?.length && (index < 0 || index === commits.length - 1)) onChange({ mode: 'commit', commit: commits[0]!.sha });
        setStepping(!stepping);
    };
    return {
        files, model, period, reading, end, scrubAt, speed, holdAt, moveTo,
        cursor: cursorRatio(model, scrubAt, mark?.at),
        /** The commit being replayed, if it is one of the branch's. */
        commit: commits?.[index],
        head,
        playing: liveSession ? !paused : stepping,
        canPlay: liveSession || !!commits?.length,
        togglePlay: liveSession ? toggleLive : toggleSteps,
        nextSpeed: () => setGear((gear + 1) % SPEEDS.length),
        stopSteps: () => setStepping(false),
        /** Back at the live head, following it. */
        follow: () => { setStepping(false); setPaused(false); setPeriod(undefined); moveTo(undefined); },
        /** Opens a recorded time; over a commit replay the source is live again first. */
        choosePeriod: (next: ReplayPeriod) => {
            setStepping(false);
            if (value.mode === 'live') { openPeriod(next); return; }
            nextPeriod.current = next;
            onChange({ mode: 'live' });
        },
    };
}

export type TimelinePlayback = ReturnType<typeof useTimelinePlayback>;
