/**
 * A place's plate (mockup place caption, M:229-230, M:2723): its rows' names as buttons, pinned at the place's label anchor
 * (`PlaceAnchor.label`, `../placeAnchors`). Every place object has one: each landmark, the HQ room, the board's pad, each
 * kiosk, each town and each building in one. A place an agent is at says so (`data-busy`). Hidden and placed by `WorldSigns`; the
 * ONE plate system for places (no place visual draws a caption of its own). A plate for several rows (the HQ's Chat and Room
 * design, the board's Board and Ideas) is named for all of them as the object's tag is (`placeName`). The row the object panel
 * shows now says "Open in the panel" (mockup M:2783), and pressing it brings that panel forward instead of opening it again. A
 * town's plates wear its colour and their icon, and count what waits there; the town's own is the design's big sign ("Make Town").
 */

import type { CSSProperties } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { worldCssVar } from '../../../scene/themeColors';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy, AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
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

/** How many things wait at a town or a building: a number to see, the words to hear. */
function Needs({ count, copy }: { count: number; copy: AgentWorldCopy }) {
    const words = fillTemplate(copy.needsYouCount, { n: count });
    return <b className="aw-place-plate__needs" role="img" aria-label={words} title={words}>{count}</b>;
}

const hueOf = (row: AgentWorldRow | undefined): CSSProperties | undefined =>
    row?.town ? { '--aw-plate-hue': worldCssVar(row.town.hue) } as CSSProperties : undefined;

/** What a row's sign says: a town's own reads "Make Town" or "My account"; everything else, its name. */
export function signWords({ title, town }: Pick<AgentWorldRow, 'title' | 'town'>, copy: Pick<AgentWorldCopy, 'townSign' | 'townSignAccount'>): string {
    if (!town || town.place) return title;
    return town.town === 'account' ? copy.townSignAccount : fillTemplate(copy.townSign, { name: title });
}

/** A row's face: the icon the menu gives the town or the place (larger on a town), the words, and what waits there. */
function RowFace({ row, copy }: { row: AgentWorldRow; copy: AgentWorldCopy }) {
    const { town } = row, words = signWords(row, copy);
    if (!town) return words;
    return <>
        {town.icon ? <Icon source={town.icon} size={town.place ? 14 : 17} className="aw-place-plate__icon" /> : null}
        <span>{words}</span>
        {town.needs ? <> <Needs count={town.needs} copy={copy} /></> : null}
    </>;
}

export function PlacePlate({ anchor, busy, copy, onOpen, openId, onFocus }: PlacePlateProps) {
    const name = placeName(anchor.rows);
    return <div className="aw-place-plate" role="group" aria-label={name} data-place={anchor.id} style={hueOf(anchor.rows[0])}
        data-kind={anchor.kind ?? undefined} data-busy={busy ? '' : undefined} hidden>
        {anchor.rows.map(row => {
            const open = row.id === openId;
            const press = open ? onFocus : onOpen ? () => onOpen(row.id) : undefined;
            const label = <><RowFace row={row} copy={copy} />{open ? <small className="aw-place-plate__open">{copy.signInPanel}</small> : null}</>;
            return press
                ? <button key={row.id} type="button" className="aw-place-plate__row" data-open={open ? '' : undefined} onClick={press}>{label}</button>
                : <span key={row.id} className="aw-place-plate__row" data-open={open ? '' : undefined}>{label}</span>;
        })}
    </div>;
}
