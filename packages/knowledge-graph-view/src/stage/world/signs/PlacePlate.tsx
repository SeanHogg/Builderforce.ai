/**
 * A landmark's plate (mockup place caption, M:229-230, M:2723): its rows' names as buttons, pinned at the landmark's label
 * anchor (`LandmarkAnchor.label`, WP-C1). A landmark an agent is at says so (`data-busy`). Hidden and placed by `WorldSigns`;
 * the ONE plate system for places (the landmarks layer draws none of its own). The row the object panel shows now says
 * "Open in the panel" (mockup M:2783), and pressing it brings that panel forward instead of opening it again.
 */

import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { LandmarkAnchor } from '../landmarks';

export interface PlacePlateProps {
    anchor: LandmarkAnchor;
    busy: boolean;
    copy: AgentWorldCopy;
    onOpen?: (id: string) => void;
    /** The place open in the panel now. */
    openId?: string;
    onFocus?: () => void;
}

export function PlacePlate({ anchor, busy, copy, onOpen, openId, onFocus }: PlacePlateProps) {
    return <div className="aw-place-plate" data-place={anchor.id} data-kind={anchor.kind} data-busy={busy ? '' : undefined} hidden>
        {anchor.rows.map(row => {
            const open = row.id === openId;
            const press = open ? onFocus : onOpen ? () => onOpen(row.id) : undefined;
            const label = open ? <>{row.title}<small className="aw-place-plate__open">{copy.signInPanel}</small></> : row.title;
            return press
                ? <button key={row.id} type="button" className="aw-place-plate__row" data-open={open ? '' : undefined} onClick={press}>{label}</button>
                : <span key={row.id} className="aw-place-plate__row" data-open={open ? '' : undefined}>{label}</span>;
        })}
    </div>;
}
