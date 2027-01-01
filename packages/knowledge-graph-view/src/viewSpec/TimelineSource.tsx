/** What the timeline replays, and the list to pick it from: live, a recorded time, a commit or a range of commits. */
import { Icon } from '@builderforce/design-system/react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import type { AgentWorldCopy, ReplaySelection } from './agentWorldTypes';
import type { Commit } from '../sourceTypes';
import { fillTemplate } from '../template';
import { ReplayPeriodPicker } from './RecordedReplayBar';
import { dateValue, replayPeriod, type RecordedReplay, type ReplayPeriodId } from './recordedReplay';
import { behindLabel, behindMs } from './timelineLanes';
import { useDismiss } from './useDismiss';
import type { TimelinePlayback } from './useTimelinePlayback';

const SHORT_SHA = 7;
const short = (sha: string) => sha.slice(0, SHORT_SHA);

interface SourceLabels { sourceText: string; sourceShort: string; sourceName?: string | undefined; detail?: string | undefined }

/** Keep the short phone label, desktop detail and accessible name in sync. */
function sourceLabels(copy: AgentWorldCopy, value: ReplaySelection, { model, scrubAt, head, commit }: TimelinePlayback): SourceLabels {
    if (value.mode === 'live') {
        if (scrubAt === undefined) return { sourceText: copy.live, sourceShort: copy.live };
        const behind = behindLabel(behindMs(model, scrubAt));
        const sourceText = fillTemplate(copy.liveBehind, { behind });
        return { sourceText, sourceShort: '−' + behind, sourceName: fillTemplate(copy.liveJumpBack, { label: sourceText }) };
    }
    const sourceText = copy[value.mode];
    const detail = value.mode === 'range' && value.from && value.to ? short(value.from) + '..' + short(value.to)
        : value.mode === 'commit' && commit ? short(commit.sha) + ' · ' + commit.title : undefined;
    return { sourceText, sourceShort: head ? short(head) : sourceText, sourceName: detail ? sourceText + ' · ' + detail : undefined, detail };
}

function SourceButton({ labels: { sourceText, sourceShort, sourceName, detail }, live, held, onClick }: { labels: SourceLabels; live: boolean; held: boolean; onClick: () => void }) {
    return <button className={'aw-btn aw-srcbtn' + (live ? ' live-on' : '')} type="button" data-testid="agent-world-replay-source"
        aria-label={sourceName ?? sourceText} title={sourceName} data-short={sourceShort} onClick={onClick}>
        <span className={'aw-rdot' + (held ? ' hollow' : '')} aria-hidden="true" hidden={!live} />
        {live && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3.5" /><path d="M3 12h5.5M15.5 12H21" />
        </svg>}
        <span className="aw-srcbtn__text" data-detail={detail}>{sourceText}</span>
    </button>;
}

export interface TimelineSourceProps {
    copy: AgentWorldCopy;
    playback: TimelinePlayback;
    value: ReplaySelection;
    onChange: (next: ReplaySelection) => void;
    commits?: readonly Commit[] | undefined;
    historyMessage?: string | undefined;
    branch?: string | undefined;
    recorded?: RecordedReplay | undefined;
    /** Why there is none, in its place. */
    recordedAbsent?: ReactNode;
    /** The name of the recorded time being replayed. */
    periodText: string | undefined;
    /** The first commit picked while comparing; the second pick completes the range. */
    anchor: string | undefined;
    onAnchor: (sha: string | undefined) => void;
    selected: (sha: string) => boolean;
    /** The workforce's budget, for a width at which the timeline's row has no place for it (`agentWorldSurface.css`). */
    budget?: ReactNode;
}

export function TimelineSource({ copy, playback, value, onChange, commits, historyMessage, branch, recorded, recordedAbsent, periodText, anchor, onAnchor, selected, budget }: TimelineSourceProps) {
    const { period, scrubAt } = playback;
    const [open, setOpen] = useState(false);
    /** "Pick a day" is chosen and its date is still to be given. */
    const [asksDate, setAsksDate] = useState(false);
    const [compare, setCompare] = useState(value.mode === 'range');
    const group = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const popId = useId();
    useEffect(() => { if (value.mode === 'range') setCompare(true); }, [value.mode]);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(group, open, close);
    useEffect(() => {
        if (open) (list.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.current?.querySelector<HTMLElement>('[role="option"]'))?.focus();
    }, [open]);

    const live = () => { playback.follow(); setAsksDate(false); onAnchor(undefined); setOpen(false); onChange({ mode: 'live' }); };
    const toggleCompare = (on: boolean) => { setCompare(on); onAnchor(undefined); };
    const pickPeriod = (id: ReplayPeriodId, date?: string) => {
        setAsksDate(id === 'day');
        const next = replayPeriod(id, Date.now(), date);
        if (!next) return;
        onAnchor(undefined);
        if (id !== 'day') setOpen(false);
        playback.choosePeriod(next);
    };
    const pickCommit = (sha: string) => {
        playback.stopSteps();
        if (compare && anchor === undefined) { onAnchor(sha); return; }
        setOpen(false);
        onChange(compare ? { mode: 'range', from: anchor ?? sha, to: sha } : { mode: 'commit', commit: sha });
        onAnchor(undefined);
    };
    const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        const options = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
        const at = options.indexOf(document.activeElement as HTMLElement);
        const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (go === undefined || options.length === 0) return;
        event.preventDefault();
        options[Math.min(options.length - 1, Math.max(0, go))]?.focus();
    };
    const labels = periodText ? { sourceText: periodText, sourceShort: periodText } : sourceLabels(copy, value, playback);
    const liveSource = value.mode === 'live' && !period;
    return (
        <div ref={group} className="aw-source">
            <SourceButton labels={labels} live={liveSource} held={scrubAt !== undefined} onClick={() => (liveSource ? live() : setOpen(true))} />
            <button className="aw-btn aw-source__more" type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={popId} aria-label={copy.replaySource}
                onClick={() => setOpen(!open)}><Icon name="chevron-down" size={14} /></button>
            <div id={popId} className="aw-srcpop" hidden={!open}>
                <div className="aw-srcpop__head">
                    {branch ? <span className="muted" data-testid="agent-world-branch">{fillTemplate(copy.fromGithub, { branch })}</span> : null}
                    <label className="aw-srcpop__compare"><input type="checkbox" data-testid="agent-world-replay-range" checked={compare} onChange={event => toggleCompare(event.target.checked)} />{copy.compareCommits}</label>
                </div>
                {budget}
                {recorded ? <ReplayPeriodPicker copy={copy} value={asksDate ? 'day' : period?.id ?? null} date={period?.id === 'day' ? dateValue(period.range.from) : ''} today={dateValue(Date.now())}
                    onPick={pickPeriod} onDate={date => pickPeriod('day', date)} /> : recordedAbsent}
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
    );
}
