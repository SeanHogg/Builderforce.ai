import { Icon } from '@builderforce/design-system/react';
import { useEffect, useId, useState } from 'react';
import type { AgentWorldCopy, AgentWorldSurfaceProps, ReplayMode, ReplaySelection } from './agentWorldTypes';

import type { Commit } from '../sourceTypes';

const MODES: readonly ReplayMode[] = ['live', 'commit', 'range'];

export function WorldTimeline({
    copy, value, onChange, commits, historyMessage, activity, openChanges,
}: {
    copy: AgentWorldCopy;
    activity?: NonNullable<AgentWorldSurfaceProps['worldState']>['files'];
    openChanges?: () => void;
    historyMessage?: string | undefined;
    commits?: readonly Commit[] | undefined;
    value: ReplaySelection;
    onChange: (next: ReplaySelection) => void;
}) {
    const [commit, setCommit] = useState(value.commit ?? '');
    const [from, setFrom] = useState(value.from ?? '');
    const [to, setTo] = useState(value.to ?? '');
    // A new selection from the host replaces the typed fields; none of the old selection's fields survive.
    useEffect(() => { setCommit(value.commit ?? ''); setFrom(value.from ?? ''); setTo(value.to ?? ''); }, [value.commit, value.from, value.to]);
    const files = value.mode === 'live' ? activity ?? [] : [];
    const times = files.map(file => file.ts);
    const first = Math.min(...times), end = Math.max(...times);
    const lanes = [...new Set(files.map(file => file.agentId))];
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const index = commits?.findIndex(item => item.sha === value.commit) ?? -1;
    useEffect(() => {
        if (!playing || !commits?.length) return;
        const timer = window.setTimeout(() => {
            const next = commits[index + 1];
            if (next) onChange({ mode: 'commit', commit: next.sha });
            else setPlaying(false);
        }, 1000 / speed);
        return () => window.clearTimeout(timer);
    }, [playing, commits, index, onChange, speed]);
    const suggestions = useId();
    const last = commits?.at(-1)?.sha ?? '';
    const pick = (mode: ReplayMode) => {
        const next: ReplaySelection = mode === 'commit' ? { mode, commit: commit || last } : mode === 'range' ? { mode, from: from || commits?.[0]?.sha || '', to: to || last } : { mode };
        setPlaying(false);
        onChange(next);
    };
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={copy.live}>
            <datalist id={suggestions}>{commits?.map(c => <option key={c.sha} value={c.sha}>{c.title}</option>)}</datalist>
            {Boolean(commits?.length) && <>
                <button className="aw-btn" type="button" aria-label={playing ? copy.stop : copy.run} aria-pressed={playing} onClick={() => {
                    if (!playing && commits?.length && index === commits.length - 1) onChange({ mode: 'commit', commit: commits[0]!.sha });
                    setPlaying(!playing);
                }}><Icon name={playing ? 'pause' : 'play'} size={14} /></button>
                <button className="aw-btn" type="button" onClick={() => setSpeed(speed === 1 ? 2 : 1)}>{speed}×</button>
            </>}
            <details className="aw-replay-menu"><summary className="aw-btn">{copy[value.mode]} ▾</summary>
            <div className="aw-timeline__modes" role="radiogroup">
                {MODES.map((mode) => (
                    <button
                        key={mode}
                        type="button"
                        className="aw-btn"
                        role="radio"
                        aria-checked={value.mode === mode}
                        data-testid={`agent-world-replay-${mode}`}
                        onClick={event => { pick(mode); event.currentTarget.closest('details')?.removeAttribute('open'); }}
                    >
                        {copy[mode === 'live' ? 'live' : mode === 'commit' ? 'commit' : 'range']}
                    </button>
                ))}
            </div>
            </details>
            {historyMessage && <p role="status" className="aw-empty">{historyMessage}</p>}
            {!historyMessage && value.mode === 'commit' ? (
                <label className="aw-field">
                    <span>{copy.commitId}</span>
                    <input list={suggestions}
                        value={commit}
                        onChange={(event) => {
                            setCommit(event.target.value);
                            onChange({ mode: 'commit', commit: event.target.value });
                        }}
                    />
                </label>
            ) : null}
            {!historyMessage && value.mode === 'range' ? (
                <div className="aw-timeline__range">
                    <label className="aw-field">
                        <span>{copy.from}</span>
                        <input list={suggestions} value={from} onChange={(event) => { setFrom(event.target.value); onChange({ mode: 'range', from: event.target.value, to }); }} />
                    </label>
                    <label className="aw-field">
                        <span>{copy.to}</span>
                        <input list={suggestions} value={to} onChange={(event) => { setTo(event.target.value); onChange({ mode: 'range', from, to: event.target.value }); }} />
                    </label>
                </div>
            ) : null}
            <div className="aw-timeplot">
                {files.map((file, i) => <button className="aw-event" type="button" key={file.agentId + ':' + file.seq + ':' + i}
                    title={file.agentId + ' · ' + file.path} aria-label={file.agentId + ' · ' + file.path} onClick={openChanges}
                    style={{ left: ((file.ts - first) / Math.max(1, end - first)) * 96 + '%', top: (lanes.indexOf(file.agentId) + .5) / lanes.length * 100 + '%' }} />)}
            {commits?.length ? <div className="aw-commits">{commits.map(c => <button type="button" className="aw-commit" key={c.sha}
                aria-label={c.title + ' · ' + c.sha} title={c.title} aria-pressed={value.commit === c.sha || value.from === c.sha || value.to === c.sha}
                onClick={() => onChange(value.mode === 'range' ? { mode: 'range', from: value.from || c.sha, to: c.sha } : { mode: 'commit', commit: c.sha })} />)}</div> : null}
            </div>
        </footer>
    );
}
