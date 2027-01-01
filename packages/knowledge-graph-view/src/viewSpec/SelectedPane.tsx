/** Selected, to the mockup (657-666): Agent / Object / Events sub-tabs. Events is the hub's log, one JSON object per line. */
import { useState, type ReactNode } from 'react';
import { IconBar, type IconName } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';

const SUBS = [
    { id: 'agent', labelKey: 'subAgent', icon: 'bot' },
    { id: 'object', labelKey: 'subObject', icon: 'three-d' },
    { id: 'events', labelKey: 'subEvents', icon: 'activity' },
] as const satisfies readonly { id: string; labelKey: keyof AgentWorldCopy; icon: IconName }[];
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
            <IconBar label={copy.tabSelected} value={sub} onPick={id => setSub(id as Sub)}
                items={SUBS.map(s => ({ id: s.id, label: copy[s.labelKey], icon: s.icon, data: { 'data-testid': `agent-world-sub-${s.id}` } }))} />
            <div role="tabpanel">{body ?? <p className="aw-empty">{copy.emptySelected}</p>}</div>
        </div>
    );
}
