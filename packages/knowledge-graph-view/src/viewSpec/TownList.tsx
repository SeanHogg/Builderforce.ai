/** The towns as a list, for what stands in for the ground (the Outline, a browser without 3D): every place in them still opens. */
import { useContext, useEffect, useRef } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { WorkspaceSiteContext, type TownsListed } from '../stage/world/hq/siteContext';
import './townList.css';

function TownList({ towns: { heading, list, goTo, shown } }: { towns: TownsListed }) {
    const nav = useRef<HTMLElement>(null);
    // A town asked for where no camera can fly to it: its part of the list is brought here, and the keyboard with it.
    useEffect(() => {
        const section = goTo && nav.current?.querySelector<HTMLElement>(`[data-town="${goTo}"]`);
        if (!section) return;
        section.scrollIntoView?.({ block: 'start' });
        section.focus({ preventScroll: true });
        shown();
    }, [goTo, shown]);
    return <nav ref={nav} className="aw-townlist" aria-label={heading} data-testid="agent-world-town-list">
        {list.map((town) => <section key={town.id} data-town={town.id} tabIndex={-1} aria-label={town.name}>
            <b>{town.name}</b>
            <ul>{town.places.map((place) => <li key={place.id}>
                <button type="button" className="ds-btn sm" onClick={place.open}><Icon source={place.icon} size={14} /> {place.name}</button>
            </li>)}</ul>
        </section>)}
    </nav>;
}

/** Nothing where the host gave no towns. */
export function TownsHere() {
    const towns = useContext(WorkspaceSiteContext)?.towns;
    return towns ? <TownList towns={towns} /> : null;
}
