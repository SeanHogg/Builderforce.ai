/** Selected, to the mockup (657-666): Agent / Object / Events sub-tabs. Events is the hub's log, one JSON object per line. */
import { useState, type ReactNode } from 'react';
import type { AgentWorldCopy } from './agentWorldTypes';

const SUBS = [
    { id: 'agent', labelKey: 'subAgent' },
    { id: 'object', labelKey: 'subObject' },
    { id: 'events', labelKey: 'subEvents' },
] as const satisfies readonly { id: string; labelKey: keyof AgentWorldCopy }[];
type Sub = (typeof SUBS)[number]['id'];

export interface SelectedPaneProps {
    copy: AgentWorldCopy;
    agent: ReactNode;
    object: ReactNode;
    events: readonly string[] | undefined;
    /** Which sub-tab opens first: the object when a place or mark was clicked. */
    initial: Sub;
}

export function SelectedPane({ copy, agent, object, events, initial }: SelectedPaneProps) {
    const [sub, setSub] = useState<Sub>(initial);
    const body = sub === 'agent' ? agent : sub === 'object' ? object : (
        <>
            <p className="aw-lognote">{copy.eventsNote}</p>
            <pre className="aw-log" data-testid="agent-world-events">{(events ?? []).join('\n')}</pre>
        </>
    );
    return (
        <div className="aw-selected">
            <div className="ds-tabs aw-subseg" role="tablist" aria-label={copy.tabSelected}>
                {SUBS.map(s => <button key={s.id} type="button" role="tab" className="ds-tab" aria-selected={sub === s.id} data-testid={`agent-world-sub-${s.id}`}
                    onClick={() => setSub(s.id)}>{copy[s.labelKey]}</button>)}
            </div>
            <div role="tabpanel">{body ?? <p className="aw-empty">{copy.emptySelected}</p>}</div>
        </div>
    );
}
