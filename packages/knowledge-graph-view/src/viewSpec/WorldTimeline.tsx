/** The world's timeline (mockup 634-647): play, speed, the replay source, per-agent lanes with commit diamonds, the clock and the workforce budget. */
import { Icon } from '@builderforce/design-system/react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { AgentWorldCopy, AgentWorldSurfaceProps, ReplayMode, ReplaySelection, WorldBudget } from './agentWorldTypes';
import type { Commit } from '../sourceTypes';
import { fillTemplate } from '../template';
import { useDismiss } from './useDismiss';

const SPEEDS = [1, 2, 4] as const;
const SHORT_SHA = 7;
const LANE_PX = 6;
const DIAMOND_PX = 5;
/** How close (CSS px) a pointer release must land to a diamond to replay that commit. */
const HIT_PX = 8;
const plotWidth = (width: number) => Math.max(1, width - 2 * DIAMOND_PX);

type FileEvent = NonNullable<NonNullable<AgentWorldSurfaceProps['worldState']>['files']>[number];
const NO_FILES: readonly FileEvent[] = [];

interface Lane { agentId: string; from: number; to: number }

/** One span per agent (first to last event) and the axis they share with the commits. */
export function timelineModel(files: readonly FileEvent[], commits: readonly Commit[] | undefined) {
    const lanes = new Map<string, Lane>();
    for (const f of files) {
        const lane = lanes.get(f.agentId);
        if (!lane) lanes.set(f.agentId, { agentId: f.agentId, from: f.ts, to: f.ts });
        else { lane.from = Math.min(lane.from, f.ts); lane.to = Math.max(lane.to, f.ts); }
    }
    const marks = (commits ?? []).map(c => ({ sha: c.sha, at: Date.parse(c.at) })).filter(c => Number.isFinite(c.at));
    let start = Infinity, end = -Infinity;
    for (const lane of lanes.values()) { start = Math.min(start, lane.from); end = Math.max(end, lane.to); }
    for (const mark of marks) { start = Math.min(start, mark.at); end = Math.max(end, mark.at); }
    if (!lanes.size && !marks.length) start = end = 0;
    return { lanes: [...lanes.values()], marks, start, span: Math.max(1, end - start) };
}

const mmss = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

const money = (n: number) => '$' + n.toFixed(2);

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
}

export function WorldTimeline({ copy, value, onChange, commits, historyMessage, activity, openChanges, branch, budget }: WorldTimelineProps) {
    const files = useMemo(() => (value.mode === 'live' ? activity ?? NO_FILES : NO_FILES), [value.mode, activity]);
    const model = useMemo(() => timelineModel(files, commits), [files, commits]);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState<number>(1);
    const [open, setOpen] = useState(false);
    const [compare, setCompare] = useState(value.mode === 'range');
    // The first commit picked while comparing; the second pick completes the range.
    const [anchor, setAnchor] = useState<string>();
    // The scrub cursor, 0..1 along the axis.
    const [scrub, setScrub] = useState<number>();
    const group = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const popId = useId();
    const head = value.mode === 'range' ? value.to : value.commit;
    const index = useMemo(() => commits?.findIndex(item => item.sha === head) ?? -1, [commits, head]);
    const mark = useMemo(() => model.marks.find(m => m.sha === head), [model, head]);
    const cursor = scrub ?? (mark ? (mark.at - model.start) / model.span : 1);
    useEffect(() => { setScrub(undefined); }, [head, value.mode]);
    useEffect(() => { if (value.mode === 'range') setCompare(true); }, [value.mode]);
    // A commit replay steps commit by commit at the chosen speed.
    useEffect(() => {
        if (!playing) return;
        if (!commits?.length || value.mode === 'live') { setPlaying(false); return; }
        const timer = window.setTimeout(() => {
            const next = commits[index + 1];
            if (next) onChange({ mode: 'commit', commit: next.sha });
            else setPlaying(false);
        }, 1000 / speed);
        return () => window.clearTimeout(timer);
    }, [playing, commits, index, onChange, speed, value.mode]);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(group, open, close);
    useEffect(() => {
        if (open) (list.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.current?.querySelector<HTMLElement>('[role="option"]'))?.focus();
    }, [open]);
    const live = () => { setPlaying(false); setScrub(undefined); setAnchor(undefined); setOpen(false); onChange({ mode: 'live' }); };
    const toggleCompare = (on: boolean) => { setCompare(on); setAnchor(undefined); };
    const pickCommit = (sha: string) => {
        setPlaying(false);
        if (compare && anchor === undefined) { setAnchor(sha); return; }
        setOpen(false);
        onChange(compare ? { mode: 'range', from: anchor ?? sha, to: sha } : { mode: 'commit', commit: sha });
        setAnchor(undefined);
    };
    // From a replay a diamond only selects; from live it starts the replay.
    const replayCommit = (sha: string) => onChange(value.mode === 'range' ? { mode: 'range', from: value.from || sha, to: sha } : { mode: 'commit', commit: sha });
    const selected = (sha: string) => value.commit === sha || value.from === sha || value.to === sha || anchor === sha;
    const mode: ReplayMode = value.mode;

    useLayoutEffect(() => {
        const el = canvas.current;
        const ctx = el && typeof el.getContext === 'function' ? el.getContext('2d') : null;
        if (!el || !ctx) return;
        const width = el.clientWidth || 300, height = el.clientHeight || 28, dpr = window.devicePixelRatio || 1;
        if (el.width !== Math.round(width * dpr)) el.width = Math.round(width * dpr);
        if (el.height !== Math.round(height * dpr)) el.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        const style = getComputedStyle(el);
        const x = (at: number) => ((at - model.start) / model.span) * plotWidth(width) + DIAMOND_PX;
        const laneArea = height - 2 * DIAMOND_PX - 2;
        const laneHeight = laneArea / Math.max(1, model.lanes.length);
        ctx.fillStyle = style.getPropertyValue('--bf-accent') || '#5b8def';
        model.lanes.forEach((lane, i) => {
            const y = 1 + laneHeight * i;
            ctx.fillRect(x(lane.from), y, Math.max(2, x(lane.to) - x(lane.from)), Math.min(LANE_PX, Math.max(1, laneHeight - 1)));
        });
        const axis = height - DIAMOND_PX - 1;
        const highlight = style.getPropertyValue('--bf-warning') || '#e0a030';
        const muted = style.getPropertyValue('--bf-text-muted') || '#888';
        for (const m of model.marks) {
            const cx = x(m.at);
            ctx.fillStyle = selected(m.sha) ? highlight : muted;
            ctx.beginPath(); ctx.moveTo(cx, axis - DIAMOND_PX); ctx.lineTo(cx + DIAMOND_PX, axis); ctx.lineTo(cx, axis + DIAMOND_PX); ctx.lineTo(cx - DIAMOND_PX, axis); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = style.getPropertyValue('--bf-text') || '#ccc';
        ctx.fillRect(cursor * plotWidth(width) + DIAMOND_PX - 1, 0, 2, height);
    }, [model, cursor, value.commit, value.from, value.to, anchor]); // eslint-disable-line react-hooks/exhaustive-deps

    const scrubTo = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        setScrub(Math.min(1, Math.max(0, (event.clientX - box.left - DIAMOND_PX) / plotWidth(box.width))));
    };
    const release = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left - DIAMOND_PX;
        let nearest: string | undefined, distance = HIT_PX;
        for (const m of model.marks) {
            const dx = Math.abs(((m.at - model.start) / model.span) * plotWidth(box.width) - x);
            if (dx <= distance) { nearest = m.sha; distance = dx; }
        }
        if (nearest) { setScrub(undefined); replayCommit(nearest); }
    };
    const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        const options = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
        const at = options.indexOf(document.activeElement as HTMLElement);
        const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (go === undefined || options.length === 0) return;
        event.preventDefault();
        options[Math.min(options.length - 1, Math.max(0, go))]?.focus();
    };
    const clock = mmss(cursor * model.span) + ' / ' + mmss(model.span);
    const used = budget ? Math.min(100, (budget.spent / Math.max(0.01, budget.cap)) * 100) : 0;
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={copy.live}>
            <button className="aw-btn" type="button" disabled={!commits?.length} aria-label={playing ? copy.stop : copy.run} aria-pressed={playing} onClick={() => {
                if (!playing && commits?.length && (index < 0 || index === commits.length - 1)) onChange({ mode: 'commit', commit: commits[0]!.sha });
                setPlaying(!playing);
            }}><Icon name={playing ? 'pause' : 'play'} size={14} /></button>
            <button className="aw-btn" type="button" disabled={!commits?.length} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!)}>{speed}×</button>
            <div ref={group} className="aw-source">
                <button className="aw-btn aw-source__live" type="button" data-testid="agent-world-replay-source" onClick={() => (mode === 'live' ? live() : setOpen(true))}>{copy[mode]}</button>
                <button className="aw-btn aw-source__more" type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={popId} aria-label={copy.replaySource}
                    onClick={() => setOpen(!open)}><Icon name="chevron-down" size={14} /></button>
                <div id={popId} className="aw-srcpop" hidden={!open}>
                    <div className="aw-srcpop__head">
                        {branch ? <span className="muted" data-testid="agent-world-branch">{fillTemplate(copy.fromGithub, { branch })}</span> : null}
                        <label className="aw-srcpop__compare"><input type="checkbox" data-testid="agent-world-replay-range" checked={compare} onChange={event => toggleCompare(event.target.checked)} />{copy.compareCommits}</label>
                    </div>
                    <div ref={list} role="listbox" aria-label={copy.replaySource} onKeyDown={onListKey}>
                    <button type="button" role="option" aria-selected={mode === 'live'} className="aw-srcpop__row" data-testid="agent-world-replay-live" onClick={live}>{copy.live}</button>
                    {historyMessage ? <p role="status" className="aw-empty">{historyMessage}</p> : commits?.map(c =>
                        <button type="button" role="option" key={c.sha} aria-selected={selected(c.sha)} className="aw-srcpop__row" data-testid="agent-world-replay-commit" onClick={() => pickCommit(c.sha)}>
                            {c.title} · {c.sha.slice(0, SHORT_SHA)}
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
                    {files.length ? <button type="button" onClick={openChanges}>{copy.tabChanges}</button> : null}
                    {commits?.map(c => <button type="button" className="aw-commit" key={c.sha} aria-label={c.title + ' · ' + c.sha} title={c.title}
                        aria-pressed={selected(c.sha)} onClick={() => replayCommit(c.sha)} />)}
                </div>
            </div>
            <span className="aw-clock" data-testid="agent-world-clock">{clock}</span>
            {budget ? <span className="aw-budget" title={copy.budget} data-testid="agent-world-budget"><span className="lbl2">{copy.budget}</span>
                <span className="bar"><i style={{ width: used + '%' }} /></span>
                <span className="mono">{fillTemplate(copy.budgetOf, { spent: money(budget.spent), cap: money(budget.cap), period: budget.period === 'day' ? copy.budgetToday : copy.budgetMonth })}{value.mode === 'live' ? '' : ' · ' + copy.live}</span>
            </span> : null}
        </footer>
    );
}
