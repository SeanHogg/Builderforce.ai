/** The world's timeline (mockup 634-647, drawLanes, syncSource, frame): play, speed, the replay source (live, a recorded time, commits), per-agent lanes, the clock and the workforce budget. */
import { Icon } from '@builderforce/design-system/react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { AgentWorldCopy, AgentWorldSurfaceProps, ReplayMode, ReplaySelection, WorldBudget } from './agentWorldTypes';
import type { Commit } from '../sourceTypes';
import { fillTemplate } from '../template';
import { useDismiss } from './useDismiss';
import { RecordedReplayBar, ReplayPeriodPicker } from './RecordedReplayBar';
import { dateValue, PERIOD_SPEEDS, recordedModel, REPLAY_PERIODS, replayPeriod, type RecordedReplay, type ReplayPeriod, type ReplayPeriodId } from './recordedReplay';
import { drawTimeline } from './timelineCanvas';
import { advanceScrub, behindLabel, behindMs, budgetShare, cursorRatio, mmss, pausesAt, plotWidth, ratioAtX, timelineEnd, timelineModel, DIAMOND_PX, type TimelinePause, type TimelineWait } from './timelineLanes';
import './worldTimeline.css';

export { timelineModel, type TimelineWait } from './timelineLanes';

const SPEEDS = [1, 2, 4] as const;
const SHORT_SHA = 7;
/** How close (CSS px) a pointer release must land to a diamond to replay that commit. */
const HIT_PX = 8;
/** Live-session playback rebuilds the world at most this often (ms); the cursor still moves every frame. */
const PLAY_EMIT_MS = 200;

type FileEvent = NonNullable<NonNullable<AgentWorldSurfaceProps['worldState']>['files']>[number];
const NO_FILES: readonly FileEvent[] = [];
const NO_WAITS: readonly TimelineWait[] = [];
const NO_PAUSES: readonly TimelinePause[] = [];

const money = (n: number) => '$' + n.toFixed(2);
const short = (sha: string) => sha.slice(0, SHORT_SHA);

export interface WorldTimelineProps {
    copy: AgentWorldCopy;
    activity?: readonly FileEvent[] | undefined;
    openChanges?: () => void;
    historyMessage?: string | undefined;
    commits?: readonly Commit[] | undefined;
    value: ReplaySelection;
    onChange: (next: ReplaySelection) => void;
    branch?: string | undefined;
    budget?: WorldBudget | undefined;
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

/** Keep the short phone label, desktop detail and accessible name in sync. */
function sourceLabels(copy: AgentWorldCopy, value: ReplaySelection, head: string | undefined, replayed: Commit | undefined, behind: string | undefined) {
    if (value.mode === 'live') {
        if (behind === undefined) return { sourceText: copy.live, sourceShort: copy.live, sourceName: undefined, detail: undefined };
        const sourceText = fillTemplate(copy.liveBehind, { behind });
        return { sourceText, sourceShort: '−' + behind, sourceName: fillTemplate(copy.liveJumpBack, { label: sourceText }), detail: undefined };
    }
    const sourceText = copy[value.mode];
    const detail = value.mode === 'range' && value.from && value.to ? short(value.from) + '..' + short(value.to)
        : value.mode === 'commit' && replayed ? short(replayed.sha) + ' · ' + replayed.title : undefined;
    return { sourceText, sourceShort: head ? short(head) : sourceText, sourceName: detail ? sourceText + ' · ' + detail : undefined, detail };
}

export function WorldTimeline({ copy, value, onChange, commits, historyMessage, activity, openChanges, branch, budget, waits, pauses, reviews, onScrub, recorded }: WorldTimelineProps) {
    const files = useMemo(() => (value.mode === 'live' ? activity ?? NO_FILES : NO_FILES), [value.mode, activity]);
    const liveWaits = value.mode === 'live' ? waits ?? NO_WAITS : NO_WAITS;
    // Read when the world last changed: an open span reaches that moment (the strip redraws on every world change).
    const livePauses = useMemo(() => (value.mode === 'live' && pauses ? pausesAt(pauses, Date.now()) : NO_PAUSES), [value.mode, pauses]);
    // A recorded time is the live session's strip over another axis, held at a moment of it.
    const [period, setPeriod] = useState<ReplayPeriod>();
    const reading = useMemo(() => (period ? recorded?.read(period.range) : undefined), [period, recorded]);
    const model = useMemo(() => (period && reading ? recordedModel(period.range, reading) : timelineModel(files, commits, liveWaits, reviews, livePauses)),
        [period, reading, files, commits, liveWaits, reviews, livePauses]);
    const end = timelineEnd(model);
    // A pointer move rebuilds the world at most once a frame.
    const frame = useRef<number | undefined>(undefined);
    const pendingAt = useRef<number | undefined>(undefined);
    const onScrubRef = useRef(onScrub);
    onScrubRef.current = onScrub;
    const emitScrub = useCallback((at: number | undefined) => {
        pendingAt.current = at;
        if (frame.current !== undefined) return;
        frame.current = requestAnimationFrame(() => { frame.current = undefined; onScrubRef.current?.(pendingAt.current); });
    }, []);
    // A commit replay steps commit by commit.
    const [stepping, setStepping] = useState(false);
    // The live session plays unless paused (mockup ui.playing starts true): at the head it follows live.
    const [paused, setPaused] = useState(false);
    const [gear, setGear] = useState(0);
    const speed: number = (period ? PERIOD_SPEEDS : SPEEDS)[gear]!;
    const [open, setOpen] = useState(false);
    /** "Pick a day" is chosen and its date is still to be given. */
    const [asksDate, setAsksDate] = useState(false);
    const [compare, setCompare] = useState(value.mode === 'range');
    // The first commit picked while comparing; the second pick completes the range.
    const [anchor, setAnchor] = useState<string>();
    // The scrubbed moment (ms); undefined at the live head or the replayed commit. A time, not a ratio: new activity must not move it.
    const [scrubAt, setScrubAt] = useState<number>();
    const scrubRef = useRef(scrubAt);
    scrubRef.current = scrubAt;
    const group = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const popId = useId();
    const mode: ReplayMode = value.mode;
    const liveSession = mode === 'live' && model.session;
    const playing = liveSession ? !paused : stepping;
    const head = value.mode === 'range' ? value.to : value.commit;
    const index = useMemo(() => commits?.findIndex(item => item.sha === head) ?? -1, [commits, head]);
    const mark = useMemo(() => model.marks.find(m => m.sha === head), [model, head]);
    const cursor = cursorRatio(model, scrubAt, mark?.at);
    /** A period begins held at its start: the person plays it, or goes to the next event. */
    const openPeriod = useCallback((next: ReplayPeriod) => { setPeriod(next); setPaused(true); setScrubAt(next.range.from); emitScrub(next.range.from); }, [emitScrub]);
    /** The period picked over a commit replay, opened once the source is live again. */
    const nextPeriod = useRef<ReplayPeriod | undefined>(undefined);
    // A pending pointer frame belongs to the old source, even for live → Back to live.
    useLayoutEffect(() => {
        setScrubAt(undefined);
        setPaused(false);
        setPeriod(undefined);
        if (nextPeriod.current) openPeriod(nextPeriod.current);
        nextPeriod.current = undefined;
        return () => {
            if (frame.current !== undefined) cancelAnimationFrame(frame.current);
            frame.current = undefined;
        };
    }, [value, openPeriod]);
    // The records went away (another project): back to the live head.
    useEffect(() => { if (period && !recorded) { setPeriod(undefined); setPaused(false); setScrubAt(undefined); emitScrub(undefined); } }, [period, recorded, emitScrub]);
    useEffect(() => { if (value.mode === 'range') setCompare(true); }, [value.mode]);
    // A commit replay steps commit by commit at the chosen speed.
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
                const stop = period ? end : undefined;
                setScrubAt(stop); emitScrub(stop); if (period) setPaused(true);
                return;
            }
            at = next;
            setScrubAt(at);
            if (now - sent >= PLAY_EMIT_MS) { sent = now; emitScrub(at); }
            id = requestAnimationFrame(tick);
        };
        id = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(id);
    }, [liveSession, paused, behindHead, speed, end, emitScrub, period]);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(group, open, close);
    useEffect(() => {
        if (open) (list.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.current?.querySelector<HTMLElement>('[role="option"]'))?.focus();
    }, [open]);
    const live = () => { setStepping(false); setPaused(false); setPeriod(undefined); setAsksDate(false); setScrubAt(undefined); emitScrub(undefined); setAnchor(undefined); setOpen(false); onChange({ mode: 'live' }); };
    const toggleCompare = (on: boolean) => { setCompare(on); setAnchor(undefined); };
    const pickPeriod = (id: ReplayPeriodId, date?: string) => {
        setAsksDate(id === 'day');
        const next = replayPeriod(id, Date.now(), date);
        if (!next) return;
        setStepping(false);
        setAnchor(undefined);
        if (id !== 'day') setOpen(false);
        if (mode === 'live') { openPeriod(next); return; }
        nextPeriod.current = next;
        onChange({ mode: 'live' });
    };
    const pickCommit = (sha: string) => {
        setStepping(false);
        if (compare && anchor === undefined) { setAnchor(sha); return; }
        setOpen(false);
        onChange(compare ? { mode: 'range', from: anchor ?? sha, to: sha } : { mode: 'commit', commit: sha });
        setAnchor(undefined);
    };
    // From a replay a diamond only selects; from live it starts the replay.
    const replayCommit = (sha: string) => onChange(value.mode === 'range' ? { mode: 'range', from: value.from || sha, to: sha } : { mode: 'commit', commit: sha });
    const selected = (sha: string) => value.commit === sha || value.from === sha || value.to === sha || anchor === sha;
    /** The cursor holds at `at` and the world rebuilds there; in the live session that is a pause. */
    const holdAt = (at: number | undefined) => {
        if (liveSession && at !== undefined) setPaused(true);
        setScrubAt(at);
        emitScrub(at);
    };
    const togglePlay = () => {
        if (liveSession) {
            if (paused) {
                // Played to its end: again from the start.
                if (period && scrubAt !== undefined && scrubAt >= end) { setScrubAt(period.range.from); emitScrub(period.range.from); }
                setPaused(false);
                return;
            }
            holdAt(scrubAt ?? end);
            return;
        }
        // Nothing in the live session to play: the branch's commits replay one by one.
        if (!stepping && commits?.length && (index < 0 || index === commits.length - 1)) onChange({ mode: 'commit', commit: commits[0]!.sha });
        setStepping(!stepping);
    };

    useLayoutEffect(() => {
        if (canvas.current) drawTimeline(canvas.current, model, cursor, selected);
    }, [model, cursor, value.commit, value.from, value.to, anchor]); // eslint-disable-line react-hooks/exhaustive-deps

    const scrubTo = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        if (model.empty) return;
        const box = event.currentTarget.getBoundingClientRect();
        const ratio = ratioAtX(event.clientX - box.left, box.width);
        holdAt(ratio >= 1 ? period && end : model.start + ratio * model.span);
    };
    const release = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left - DIAMOND_PX;
        let nearest: string | undefined, distance = HIT_PX;
        for (const m of model.marks) {
            const dx = Math.abs(((m.at - model.start) / model.span) * plotWidth(box.width) - x);
            if (dx <= distance) { nearest = m.sha; distance = dx; }
        }
        if (nearest) { setScrubAt(undefined); emitScrub(undefined); replayCommit(nearest); }
    };
    const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        const options = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
        const at = options.indexOf(document.activeElement as HTMLElement);
        const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (go === undefined || options.length === 0) return;
        event.preventDefault();
        options[Math.min(options.length - 1, Math.max(0, go))]?.focus();
    };
    const periodText = period && copy[REPLAY_PERIODS.find(({ id }) => id === period.id)!.label] as string | undefined;
    const { sourceText, sourceShort, sourceName, detail } = periodText ? { sourceText: periodText, sourceShort: periodText, sourceName: undefined, detail: undefined }
        : sourceLabels(copy, value, head, commits?.[index], scrubAt === undefined ? undefined : behindLabel(behindMs(model, scrubAt)));
    const liveSource = mode === 'live' && !period;
    const clock = mmss(cursor * model.span) + ' / ' + mmss(model.span);
    const share = budget ? budgetShare(budget) : undefined;
    const canPlay = liveSession || !!commits?.length;
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={periodText ?? copy.live}>
            {period && recorded && reading ? <RecordedReplayBar copy={copy} source={recorded} period={period} reading={reading} at={scrubAt ?? period.range.from} onHold={holdAt} /> : null}
            <button className="aw-btn" type="button" disabled={!canPlay} aria-label={playing ? copy.stop : copy.run} data-testid="agent-world-play" onClick={togglePlay}>
                <Icon name={playing ? 'pause' : 'play'} size={14} /></button>
            <button className="aw-btn aw-speed" type="button" disabled={!canPlay} title={fillTemplate(copy.replaySpeed, { speed: speed + '×' })}
                onClick={() => setGear((gear + 1) % SPEEDS.length)}>{speed}×</button>
            <div ref={group} className="aw-source">
                <button className={'aw-btn aw-srcbtn' + (liveSource ? ' live-on' : '')} type="button" data-testid="agent-world-replay-source"
                    aria-label={sourceName ?? sourceText} title={sourceName} data-short={sourceShort} onClick={() => (liveSource ? live() : setOpen(true))}>
                    <span className={'aw-rdot' + (scrubAt === undefined ? '' : ' hollow')} aria-hidden="true" hidden={!liveSource} />
                    {liveSource && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="3.5" /><path d="M3 12h5.5M15.5 12H21" />
                    </svg>}
                    <span className="aw-srcbtn__text" data-detail={detail}>{sourceText}</span>
                </button>
                <button className="aw-btn aw-source__more" type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={popId} aria-label={copy.replaySource}
                    onClick={() => setOpen(!open)}><Icon name="chevron-down" size={14} /></button>
                <div id={popId} className="aw-srcpop" hidden={!open}>
                    <div className="aw-srcpop__head">
                        {branch ? <span className="muted" data-testid="agent-world-branch">{fillTemplate(copy.fromGithub, { branch })}</span> : null}
                        <label className="aw-srcpop__compare"><input type="checkbox" data-testid="agent-world-replay-range" checked={compare} onChange={event => toggleCompare(event.target.checked)} />{copy.compareCommits}</label>
                    </div>
                    {recorded ? <ReplayPeriodPicker copy={copy} value={asksDate ? 'day' : period?.id ?? null} date={period?.id === 'day' ? dateValue(period.range.from) : ''} today={dateValue(Date.now())}
                        onPick={pickPeriod} onDate={date => pickPeriod('day', date)} /> : null}
                    <div ref={list} role="listbox" aria-label={copy.replaySource} onKeyDown={onListKey}>
                    <button type="button" role="option" aria-selected={liveSource} className="aw-srcpop__row" data-testid="agent-world-replay-live" onClick={live}>{copy.live}</button>
                    {historyMessage ? <p role="status" className="aw-empty">{historyMessage}</p> : commits?.map(c =>
                        <button type="button" role="option" key={c.sha} aria-selected={selected(c.sha)} className="aw-srcpop__row" data-testid="agent-world-replay-commit" onClick={() => pickCommit(c.sha)}>
                            {c.title} · {short(c.sha)}
                        </button>)}
                    </div>
                    <p className="aw-srcpop__hint">{copy.srcHint}</p>
                </div>
            </div>
            <div className="aw-timeplot">
                <canvas ref={canvas} className="aw-lanes" aria-hidden="true" data-testid="agent-world-lanes"
                    onPointerDown={event => { event.currentTarget.setPointerCapture?.(event.pointerId); scrubTo(event); }}
                    onPointerMove={event => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) scrubTo(event); }}
                    onPointerUp={release} />
                {/* The lanes and diamonds for the keyboard and assistive tech: the canvas only draws them. */}
                <div className="aw-sr">
                    {files.length && !period ? <button type="button" onClick={openChanges}>{copy.tabChanges}</button> : null}
                    {commits?.map(c => <button type="button" className="aw-commit" key={c.sha} aria-label={c.title + ' · ' + c.sha} title={c.title}
                        aria-pressed={selected(c.sha)} onClick={() => replayCommit(c.sha)} />)}
                    {onScrub ? model.waits.map(wait => <button type="button" className="aw-wait" key={'w' + wait.agentId + wait.ts}
                        aria-label={fillTemplate(copy.timelineWaiting, { agent: wait.agentId })} onClick={() => holdAt(wait.ts)} />) : null}
                    {onScrub ? model.flags.map(at => <button type="button" className="aw-flag" key={'f' + at}
                        aria-label={copy.timelineReview} onClick={() => holdAt(at)} />) : null}
                </div>
            </div>
            {/* A recorded time says its moment in its own bar. */}
            <span className="aw-clock" data-testid="agent-world-clock">{period ? null : clock}</span>
            {budget && share ? <span className="aw-budget" title={copy.budget} data-testid="agent-world-budget" data-over={share.over}><span className="lbl2">{copy.budget}</span>
                <span className="bar" role="meter" aria-label={copy.budget} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share.percent)}><i style={{ width: share.percent + '%' }} /></span>
                <span className="mono">{fillTemplate(copy.budgetOf, { spent: money(budget.spent), cap: money(budget.cap), period: budget.period === 'day' ? copy.budgetToday : copy.budgetMonth })}{value.mode === 'live' ? '' : ' · ' + copy.live}</span>
            </span> : null}
        </footer>
    );
}
