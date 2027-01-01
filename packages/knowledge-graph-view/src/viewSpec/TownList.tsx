/** The towns as a list, where the World cannot be drawn in 3D: every place in them still opens. */
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import type { WorldTown } from './worldTowns';

export function TownList({ copy, towns }: { copy: AgentWorldCopy; towns: readonly WorldTown[] }) {
    return <nav className="aw-townlist" aria-label={copy.townsHeading} data-testid="agent-world-town-list">
        {towns.map((town) => <section key={town.id} aria-label={town.name}>
            <b>{town.name}</b>
            <ul>{town.places.map((place) => <li key={place.id}>
                <button type="button" className="ds-btn sm" onClick={place.open}><Icon source={place.icon} size={14} /> {place.name}</button>
            </li>)}</ul>
        </section>)}
    </nav>;
}
