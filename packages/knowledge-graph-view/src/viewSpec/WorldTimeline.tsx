import { useEffect, useState } from 'react';
import type { AgentWorldCopy, ReplayMode, ReplaySelection } from './agentWorldTypes';

const MODES: readonly ReplayMode[] = ['live', 'commit', 'range'];

export function WorldTimeline({
    copy, value, onChange,
}: {
    copy: AgentWorldCopy;
    value: ReplaySelection;
    onChange: (next: ReplaySelection) => void;
}) {
    const [commit, setCommit] = useState(value.commit ?? '');
    const [from, setFrom] = useState(value.from ?? '');
    const [to, setTo] = useState(value.to ?? '');
    // A new selection from the host replaces the typed fields; none of the old selection's fields survive.
    useEffect(() => { setCommit(value.commit ?? ''); setFrom(value.from ?? ''); setTo(value.to ?? ''); }, [value.commit, value.from, value.to]);
    const pick = (mode: ReplayMode) => {
        const next: ReplaySelection = mode === 'commit' ? { mode, commit } : mode === 'range' ? { mode, from, to } : { mode };
        onChange(next);
    };
    return (
        <footer className="aw-timeline" data-testid="agent-world-timeline" aria-label={copy.live}>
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
            {value.mode === 'commit' ? (
                <label className="aw-field">
                    <span>{copy.commitId}</span>
                    <input
                        value={commit}
                        onChange={(event) => {
                            setCommit(event.target.value);
                            onChange({ mode: 'commit', commit: event.target.value });
                        }}
                    />
                </label>
            ) : null}
            {value.mode === 'range' ? (
                <div className="aw-timeline__range">
                    <label className="aw-field">
                        <span>{copy.from}</span>
                        <input value={from} onChange={(event) => { setFrom(event.target.value); onChange({ mode: 'range', from: event.target.value, to }); }} />
                    </label>
                    <label className="aw-field">
                        <span>{copy.to}</span>
                        <input value={to} onChange={(event) => { setTo(event.target.value); onChange({ mode: 'range', from, to: event.target.value }); }} />
                    </label>
                </div>
            ) : null}
        </footer>
    );
}
