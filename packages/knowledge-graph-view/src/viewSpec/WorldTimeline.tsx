import { useEffect, useId, useState } from 'react';
import type { AgentWorldCopy, ReplayMode, ReplaySelection } from './agentWorldTypes';

import type { Commit } from '../sourceTypes';

const MODES: readonly ReplayMode[] = ['live', 'commit', 'range'];

export function WorldTimeline({
    copy, value, onChange, commits, historyMessage,
}: {
    copy: AgentWorldCopy;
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
    const suggestions = useId();
    const last = commits?.at(-1)?.sha ?? '';
    const pick = (mode: ReplayMode) => {
        const next: ReplaySelection = mode === 'commit' ? { mode, commit: commit || last } : mode === 'range' ? { mode, from: from || commits?.[0]?.sha || '', to: to || last } : { mode };
        onChange(next);
    };
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={copy.live}>
            <datalist id={suggestions}>{commits?.map(c => <option key={c.sha} value={c.sha}>{c.title}</option>)}</datalist>
            <div className="aw-timeline__modes" role="radiogroup">
                {MODES.map((mode) => (
                    <button
                        key={mode}
                        type="button"
                        className="aw-btn"
                        role="radio"
                        aria-checked={value.mode === mode}
                        data-testid={`agent-world-replay-${mode}`}
                        onClick={() => pick(mode)}
                    >
                        {copy[mode === 'live' ? 'live' : mode === 'commit' ? 'commit' : 'range']}
                    </button>
                ))}
            </div>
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
            {commits?.length ? <div className="aw-commits">{commits.map(c => <button type="button" className="aw-commit" key={c.sha}
                aria-label={c.title + ' · ' + c.sha} title={c.title} aria-pressed={value.commit === c.sha || value.from === c.sha || value.to === c.sha}
                onClick={() => onChange(value.mode === 'range' ? { mode: 'range', from: value.from || c.sha, to: c.sha } : { mode: 'commit', commit: c.sha })} />)}</div> : null}
        </footer>
    );
}
