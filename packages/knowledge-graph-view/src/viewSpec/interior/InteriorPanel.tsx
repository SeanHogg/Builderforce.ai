/**
 * Inside an object, as lists: Parts, Flow and Checks. The World draws the same three beside it; on a phone, and where there is no
 * WebGL, this is all of it.
 */
import { useEffect, useState } from 'react';
import { Icon, IconBar } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { ObjectReadings } from '../objectViewModel';
import type { InteriorLevel } from './interiorLevel';
import type { InteriorSource } from './interiorSource';
import { INTERIOR_TABS, type InteriorTab } from './interiorState';
import type { InteriorLive } from './useInteriorLive';
import { InteriorChecks } from './InteriorChecks';
import { InteriorFlow } from './InteriorFlow';
import { InteriorParts } from './InteriorParts';
import './interior.css';

/** What the lists can ask for. */
export interface InteriorActions {
    tab(tab: InteriorTab): void;
    choose(partId: string | null): void;
    /** Shows a part's details where it stands. */
    reveal(partId: string): void;
    step(step: number | null): void;
    play(on: boolean): void;
    enterPart(partId: string): void;
    enterObject(objectId: string): void;
    canEnterObject(objectId: string): boolean;
    /** Opens a board object in the host's own editor; absent ⇒ this object. */
    openObject(objectId?: string): void;
    recheck(): void;
}

export interface InteriorViewProps {
    copy: AgentWorldCopy;
    source: InteriorSource;
    level: InteriorLevel;
    chosen: string | null;
    step: number | null;
    playing: boolean;
    actions: InteriorActions;
}

const TAB_UI: Readonly<Record<InteriorTab, { icon: string; label: keyof AgentWorldCopy }>> = {
    parts: { icon: 'apps', label: 'insideParts' },
    flow: { icon: 'workflow', label: 'insideFlow' },
    checks: { icon: 'check-square', label: 'insideChecks' },
};

export function interiorReadings(copy: AgentWorldCopy, tab: InteriorTab, actions: InteriorActions): ObjectReadings {
    return {
        tabListLabel: copy.insideTabs,
        active: tab,
        tabs: INTERIOR_TABS.map((id) => ({ id, icon: TAB_UI[id].icon, label: copy[TAB_UI[id].label] })),
        onChange: (id) => actions.tab(id as InteriorTab),
    };
}

/** Whether the server half is in, and the way to ask for it again. */
function LiveBar({ copy, live, onAgain }: { copy: AgentWorldCopy; live: InteriorLive['state']; onAgain(): void }) {
    if (live === 'loading') return <p className="aw-inside__live" role="status"><Icon name="refresh" size={14} /><span>{copy.insideReading}</span></p>;
    if (live === 'failed') return <div className="aw-inside__live" role="alert" data-failed="">
        <Icon name="warning" size={14} /><span>{copy.insideReadFailed}</span>
        <IconBar mode="actions" label={copy.insideReadFailed} value={null} items={[{ id: 'retry', label: copy.retry, icon: 'refresh', run: onAgain }]} /></div>;
    return null;
}

export function InteriorPanel({ tab, live, ...view }: InteriorViewProps & { tab: InteriorTab; live: InteriorLive['state'] }) {
    const { copy, actions } = view;
    // The part a Fix opened: its editor takes the keyboard.
    const [fixing, setFixing] = useState<string | null>(null);
    useEffect(() => { if (view.chosen === null) setFixing(null); }, [view.chosen]);
    const label = copy[TAB_UI[tab].label];
    return <div className="aw-inside" data-testid="agent-world-inside">
        <LiveBar copy={copy} live={live} onAgain={actions.recheck} />
        <div role="tabpanel" aria-label={label} data-reading={tab}>
            {tab === 'parts' ? <InteriorParts {...view} fixing={fixing} /> : tab === 'flow' ? <InteriorFlow {...view} />
                : <InteriorChecks {...view} busy={live === 'loading'} onFix={setFixing} />}
        </div>
    </div>;
}
