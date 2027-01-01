/** The Selected tab's content. A place opens its object actions. A person or host-supplied panel opens the agent tab. */
import { Icon, IconBar } from '@builderforce/design-system/react';
import { ACTIONS, AFFORD } from '../stage/interaction/affordances';
import { kindOfPlace } from '../stage/world/placeRegistry';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldSurfaceProps } from './agentWorldTypes';
import { SelectedPane, type SelectedPaneProps } from './SelectedPane';

export function DrawerSelection({ copy, events, drawerSelection, siteSelection, custom, graph, setPanel, openPlace }: {
    copy: AgentWorldCopy; events: SelectedPaneProps['events']; drawerSelection: AgentWorldSurfaceProps['selected'];
    siteSelection: AgentWorldRow | undefined; custom: SelectedPaneProps['agent']; graph: boolean;
    setPanel: (element: HTMLDivElement | null) => void; openPlace: (id: string) => void;
}) {
    const person = siteSelection ? undefined : drawerSelection;
    const stageCard = graph && !drawerSelection && !custom;
    return (
        <SelectedPane key={drawerSelection?.id ?? 'none'} copy={copy} events={events} initial={custom || person ? 'agent' : 'object'}
            agent={custom ?? (person ? <p className="aw-rows"><span>{person.title}</span>{person.detail ? <small> {person.detail}</small> : null}</p> : undefined)}
            object={siteSelection ? <div className="aw-actbar__name">
                <Icon name={AFFORD[kindOfPlace(siteSelection)].icon} size={13} /><span>{siteSelection.title}</span>
                <IconBar mode="actions" label={copy.actionBar} value={null}
                    items={[{ id: 'open', label: copy[ACTIONS.open.label], icon: ACTIONS.open.icon, data: { 'data-act': 'open' }, run: () => openPlace(siteSelection.id) }]} /></div>
                : stageCard ? <div ref={setPanel} data-world-graph-panel="" /> : undefined} />
    );
}
