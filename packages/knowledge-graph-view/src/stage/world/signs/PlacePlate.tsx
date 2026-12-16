/**
 * A landmark's plate (mockup place caption, M:229-230, M:2723): its rows' names as buttons, pinned at the landmark's label
 * anchor (`LandmarkAnchor.label`, WP-C1). A landmark an agent is at says so (`data-busy`). Hidden and placed by `WorldSigns`;
 * the ONE plate system for places (the landmarks layer draws none of its own).
 */

import type { LandmarkAnchor } from '../landmarks';

export function PlacePlate({ anchor, busy, onOpen }: { anchor: LandmarkAnchor; busy: boolean; onOpen?: (id: string) => void }) {
    return <div className="aw-place-plate" data-place={anchor.id} data-kind={anchor.kind} data-busy={busy ? '' : undefined} hidden>
        {anchor.rows.map(row => onOpen
            ? <button key={row.id} type="button" className="aw-place-plate__row" onClick={() => onOpen(row.id)}>{row.title}</button>
            : <span key={row.id} className="aw-place-plate__row">{row.title}</span>)}
    </div>;
}
