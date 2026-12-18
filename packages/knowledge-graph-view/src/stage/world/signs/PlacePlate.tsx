/**
 * A place's plate (mockup place caption, M:229-230, M:2723): its rows' names as buttons, pinned at the place's label anchor
 * (`PlaceAnchor.label`, `../placeAnchors`). Every place object has one: each landmark, the HQ room, the board's pad and each
 * kiosk. A place an agent is at says so (`data-busy`). Hidden and placed by `WorldSigns`; the ONE plate system for places
 * (no place visual draws a caption of its own). A plate for several rows (the HQ's Chat and Room design, the board's Board and
 * Ideas) is named for all of them as the object's tag is (`placeName`). The row the object panel shows now says
 * "Open in the panel" (mockup M:2783), and pressing it brings that panel forward instead of opening it again.
 */

import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { PlaceAnchor } from '../placeAnchors';
import { placeName } from '../placeHandle';

export interface PlacePlateProps {
    anchor: PlaceAnchor;
    busy: boolean;
    copy: AgentWorldCopy;
    onOpen?: (id: string) => void;
    /** The place open in the panel now. */
    openId?: string;
    onFocus?: () => void;
}

export function PlacePlate({ anchor, busy, copy, onOpen, openId, onFocus }: PlacePlateProps) {
    const name = placeName(anchor.rows);
    return <div className="aw-place-plate" role="group" aria-label={name} data-place={anchor.id}
        data-kind={anchor.kind ?? undefined} data-busy={busy ? '' : undefined} hidden>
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
